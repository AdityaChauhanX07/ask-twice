import { findCase } from '@/server/cases';
import { findGuardian } from '@/server/families';
import { picture } from '@/server/message';
import { currentSignIn } from '@/server/sign-in';

type Context = { params: Promise<{ id: string; caseId: string; position: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id, caseId, position } = await params;
  const signIn = await currentSignIn();
  const guardian = signIn && (await findGuardian(id, signIn, { demo: true }));
  const found = guardian && (await findCase(id, caseId));
  return found ? picture(found.message.id, position) : new Response(null, { status: 404 });
}
