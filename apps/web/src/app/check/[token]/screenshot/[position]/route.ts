import { findCheck } from '@/server/checks';
import { picture } from '@/server/message';
import { currentSignIn } from '@/server/sign-in';

type Context = { params: Promise<{ token: string; position: string }> };

/** For the one person the check was sent to. */
export async function GET(_request: Request, { params }: Context) {
  const { token, position } = await params;
  const signIn = await currentSignIn();
  const found = signIn && (await findCheck(token, signIn));
  return found ? picture(found.message.id, position) : new Response(null, { status: 404 });
}
