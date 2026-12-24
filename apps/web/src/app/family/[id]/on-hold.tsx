import { contactsToAsk, type findCase } from '@/server/cases';
import { claimOf } from '@/server/timeline';
import { button } from '../../button';
import { Submit } from '../../submit';
import { Clock } from '../../time';
import { decide } from './cases/[caseId]/actions';

type Case = NonNullable<Awaited<ReturnType<typeof findCase>>>;

/** What a guardian can do about a message we can't check with anyone ourselves. */
export async function OnHold({ found }: { found: Case }) {
  const { id, familyId, createdAt } = found.case;
  const contacts = await contactsToAsk(familyId);
  const { name } = found.parent;
  const act = decide.bind(null, familyId, id);
  return (
    <div className="grid items-center gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
      <p className="rounded-lg border-[9px] border-ink bg-lcd px-5 pt-4 pb-3.5 font-black font-dots text-3xl text-[#1b2116] leading-tight max-md:text-2xl">
        {claimOf(found).wants || 'can’t read it'}
        <span className="block">nobody to ask</span>
        <span className="mt-3 block text-xl">
          on hold since <Clock at={createdAt} />
        </span>
      </p>
      <div>
        <h2 className="subtitle">Call {name} and look at it together</h2>
        <p>Then tell us how it ended.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <form action={act}>
            <input type="hidden" name="decision" value="scam" />
            <Submit>It’s a scam. Tell {name} not to pay</Submit>
          </form>
          <form action={act}>
            <input type="hidden" name="decision" value="close" />
            <Submit look="outline">We’ve sorted it out on the phone</Submit>
          </form>
        </div>
        {contacts.length > 0 && (
          <form action={act} className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <input type="hidden" name="decision" value="ask" />
            <label htmlFor={`contact-${id}`}>
              Or, if it says it’s from one of these, ask them:
            </label>
            <span className="flex items-center gap-3">
              <select
                id={`contact-${id}`}
                name="contact"
                className="dropdown min-h-11 rounded-lg border-2 border-ink bg-paper pr-9 pl-3"
              >
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.name}
                  </option>
                ))}
              </select>
              <button type="submit" className={button.link}>
                Ask them
              </button>
            </span>
          </form>
        )}
      </div>
    </div>
  );
}
