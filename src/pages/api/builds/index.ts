import type { APIRoute } from 'astro';
import { createBuild, listBuilds, validate, ValidationError } from '../../../lib/builds';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

export const GET: APIRoute = async ({ url }) => {
  const god = url.searchParams.get('god') ?? undefined;
  return json(await listBuilds({ god }));
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const build = await createBuild(validate(await request.json()));
    return json(build, 201);
  } catch (e) {
    if (e instanceof ValidationError || e instanceof SyntaxError) return json({ error: e.message }, 400);
    throw e;
  }
};
