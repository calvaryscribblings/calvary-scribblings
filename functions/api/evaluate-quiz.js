import { readStoryBody, STORY_NOT_FOUND, isReadableStory } from './_story-body.js';
import { consume, limitResponse } from './_ratelimit.js';
import { EVAL_CAPS, EVAL_TOOL, SYSTEM_PROMPT_STRICT, SYSTEM_PROMPT_SOFT, buildHardballPrompt, buildEssaysPrompt, stripHtml } from './_quizMarker.js';

// QUIZ-1: the caps, the prompts and the tool moved to ./_quizMarker.js, shared with functions/api/quiz.js.
// This endpoint stays only for quiz cards cached before QUIZ-1; it retires once the rules close the
// client writes (docs/QUIZZES.md).
export { EVAL_CAPS };
import { isId } from '../../app/lib/ids.js';

const FB_DB = 'https://calvary-scribblings-default-rtdb.europe-west1.firebasedatabase.app';


function evalJson(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function verifyToken(token, apiKey) {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    }
  );
  if (!res.ok) return null;
  const data = await res.json();
  return data?.users?.[0]?.localId ?? null;
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const authHeader = request.headers.get('authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return evalJson({ error: 'Unauthorised.' }, 401);

  const uid = await verifyToken(token, env.NEXT_PUBLIC_FIREBASE_API_KEY);
  if (!uid) return evalJson({ error: 'Unauthorised.' }, 401);

  let body;
  try { body = await request.json(); }
  catch { return evalJson({ error: 'Invalid request body.' }, 400); }

  const { slug, type, attemptIndex } = body;
  console.log('[evaluate-quiz] uid:', uid, '| slug:', slug, '| type:', type);

  if (!isId('slug', slug) || !['hardball', 'essays'].includes(type)) // LIVE-PATHS-1: shape only, before the limiter's write, so a bad id sends nothing anywhere
    return evalJson({ error: 'slug and type are required.' }, 400);

  // THE CEILING, charged before any work is done — before the story is read and long
  // before Anthropic is called. A refused caller costs one database increment and nothing
  // else. See EVAL_CAPS above for where the numbers come from; consume() fails closed, so
  // a limiter that cannot reach its counter store refuses rather than waving the call
  // through. There is deliberately no `catch` around this: consume() never throws, and a
  // try/catch here is exactly how a fail-closed limiter becomes a fail-open one.
  const verdict = await consume(context, EVAL_CAPS(env, uid));
  if (!verdict.ok) {
    console.warn('[evaluate-quiz] refused | uid:', uid, '|', verdict.reason, verdict.scope ?? '');
    return limitResponse(verdict);
  }

  let story;
  try {
    const fbRes = await fetch(`${FB_DB}/cms_stories/${encodeURIComponent(slug)}.json`);
    if (!fbRes.ok) throw new Error(`Firebase ${fbRes.status}`);
    story = await fbRes.json();
  } catch (e) {
    console.error('[evaluate-quiz] Firebase error:', e.message);
    return evalJson({ error: `Failed to fetch story: ${e.message}` }, 500);
  }
  // W27: HIDDEN IS 404, the rule story.js holds — before the body is read, so a hidden
  // story's text can never reach a prompt or an answer. Same rule, same body (_story-body.js).
  if (!isReadableStory(story)) return evalJson(STORY_NOT_FOUND, 404);

  // Phase T1: the body moved to story_bodies/<slug> (`.read: false`). The fetch above
  // still reads cms_stories for TITLE and AUTHOR, which are public metadata and stay
  // there. Only the body needs a credential, and this is NOT a second gate — no tier,
  // no window. See functions/api/_story-body.js.
  let storyBody;
  try {
    storyBody = await readStoryBody(env, slug);
  } catch (e) {
    console.error('[evaluate-quiz] story body read failed:', e.message);
    return evalJson({ error: 'Could not read the story just now. Please try again.' }, 502);
  }

  const storyText = stripHtml(storyBody.content || '');
  if (!storyText) return evalJson({ error: 'Story has no content.' }, 400);

  const title = story.title || slug;
  const author = story.author || 'Unknown';

  let prompt;
  if (type === 'hardball') {
    const { hardball, answer } = body;
    if (!hardball?.question || !Array.isArray(hardball.keywords) || typeof answer !== 'string')
      return evalJson({ error: 'hardball (question, keywords) and answer are required.' }, 400);
    prompt = buildHardballPrompt(title, author, storyText, hardball, answer);
  } else {
    const { essays, answers } = body;
    if (!Array.isArray(essays) || !Array.isArray(answers))
      return evalJson({ error: 'essays and answers arrays are required.' }, 400);
    prompt = buildEssaysPrompt(title, author, storyText, essays, answers);
  }

  console.log('[evaluate-quiz] prompt length:', prompt.length, '| calling Claude...');

  let evalResult;
  try {
    const aRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1024,
        system: (typeof attemptIndex === 'number' && attemptIndex >= 1) ? SYSTEM_PROMPT_SOFT : SYSTEM_PROMPT_STRICT,
        tools: [EVAL_TOOL],
        tool_choice: { type: 'tool', name: 'evaluate_answers' },
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    console.log('[evaluate-quiz] Claude status:', aRes.status);
    if (!aRes.ok) {
      const errText = await aRes.text();
      console.error('[evaluate-quiz] Claude error:', errText);
      throw new Error(`Anthropic ${aRes.status}: ${errText.slice(0, 200)}`);
    }

    const aData = await aRes.json();
    const toolBlock = aData.content?.find(b => b.type === 'tool_use' && b.name === 'evaluate_answers');
    if (!toolBlock?.input) throw new Error('No tool_use block in response.');
    evalResult = toolBlock.input;
  } catch (e) {
    console.error('[evaluate-quiz] evaluator threw:', e.message);
    return evalJson({ error: e.message, fallback: true }, 500);
  }

  if (type === 'hardball') {
    if (typeof evalResult.hardball?.passed !== 'boolean') {
      console.error('[evaluate-quiz] malformed hardball result:', JSON.stringify(evalResult).slice(0, 200));
      return evalJson({ error: 'Malformed evaluator response.', fallback: true }, 500);
    }
  } else {
    if (!Array.isArray(evalResult.essays) || evalResult.essays.some(e => typeof e.score !== 'number')) {
      console.error('[evaluate-quiz] malformed essays result:', JSON.stringify(evalResult).slice(0, 200));
      return evalJson({ error: 'Malformed evaluator response.', fallback: true }, 500);
    }
  }

  console.log(
    '[evaluate-quiz] success |', type,
    type === 'hardball' ? '| passed:' + evalResult.hardball.passed : '| essays:' + evalResult.essays.length
  );
  return evalJson({ ...evalResult, evaluatedBy: 'claude-sonnet-4-6' });
}
