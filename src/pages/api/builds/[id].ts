import type { APIRoute } from 'astro';
import { deleteBuild, getBuild, updateBuild, validate, ValidationError } from '../../../lib/builds';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const handle = (fn: APIRoute): APIRoute => async (ctx) => {
  try {
    return await fn(ctx);
  } catch (e) {
    if (e instanceof ValidationError || e instanceof SyntaxError) return json({ error: e.message }, 400);
    throw e;
  }
};

export const GET = handle(async ({ params }) => {
  const build = await getBuild(params.id!);
  return build ? json(build) : json({ error: 'Build not found' }, 404);
});

export const PUT = handle(async ({ params, request }) => {
  const build = await updateBuild(params.id!, validate(await request.json()));
  return build ? json(build) : json({ error: 'Build not found' }, 404);
});

export const DELETE = handle(async ({ params }) => {
  return (await deleteBuild(params.id!)) ? new Response(null, { status: 204 }) : json({ error: 'Build not found' }, 404);
});
