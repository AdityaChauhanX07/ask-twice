# Threat model

Ask Twice is worth attacking for one reason: a "yes" from it makes a parent pay. So the main question here is how a scammer could get a false "yes", or stop a true "no" from arriving. The second is what someone could learn about a family.

We assume the scammer knows the family's names, relationships, photos and writing style, can send the parent anything, can guess the family's Ask Twice address, and has read this file.

## Getting a false "yes"

| Attack | What stops it |
| --- | --- |
| Replying "yes, it's me" to our emails | Replies from relatives are ignored. An answer only counts on the check page. |
| Using a leaked or forwarded check link | The link works once, for 20 minutes, and only for the SSOJet account and passkey of the person it was sent to. Anyone else gets a 404. We store a hash of the token, not the token. |
| Taking over the relative's mailbox | SSOJet would sign the scammer in with an emailed code, and let them add a passkey of their own. Neither is accepted: an answer needs the passkey the relative joined with. |
| Claiming someone else's passkey use | We learn that a passkey was used from its last-used time. Each use counts for one session, and if two sessions claim the same one, neither can answer. |
| Answering for a relative | Only the person named in the message can say yes. Anyone else we ask can say no, or that they aren't sure. |
| Adding a fake relative to the family | Only guardians can change it, within 10 minutes of a passkey sign-in, and every guardian and parent gets an email. When someone joins, the guardians are asked to call them. |
| Adding the parent to a stranger's family | The parent has to confirm a family before it shows up on their upload page. |
| Instructions to our model inside the message | The model's answer is data that the policy engine checks. It can't write to anyone or say yes. Messages that talk to our software go to a guardian, by the model's judgement and by a fixed rule. |
| Making the model misread the amount or the address | Both are kept only if they really occur in the message, and the relative sees the original message above them. |
| Putting words in our reply | Every email is a fixed template. The only parts of a message that reach a parent are an amount and an address a relative has confirmed. |

## Stopping a "no"

| Attack | What stops it |
| --- | --- |
| Making the message look harmless | "Nothing asked" needs the model and a list of money words to agree, and a message we could read in full. |
| Keeping the relative busy | After 10 minutes we ask the next one. After 20 the parent is told it isn't confirmed and not to pay. |
| Pretending to be the parent | Mail that fails SPF or DMARC goes to a guardian. Replies go to the parent's registered address, whatever the message's Reply-To says. |
| Using up our email or model time | A parent can have 20 messages a day checked by email and 20 on the site, and is told when that runs out. Demo visitors get at most 3 real emails each. One address can make 600 requests a minute. |
| Forging Agentboxd's webhook | It has to be signed with our secret and less than five minutes old. It only names a message, which we then fetch ourselves. A message is handled once, however often it's announced. |
| Crashing us at the right moment | Every step is a job that is retried, and the 20-minute deadline is stored in the database when the message arrives. |

## Reading about a family

| Attack | What stops it |
| --- | --- |
| Opening another family's pages | Every query is scoped to the family of whoever is signed in, and tests try to reach across. |
| Script in a forwarded message | Messages are shown as plain text. The content security policy only runs scripts carrying a nonce that is new for every page. |
| A dangerous link or file | We never open links from messages. Uploaded pictures are redrawn before they're stored. Only pictures are shown, and those are served in a sandbox. |
| Copying the database | Message text and uploaded pictures are encrypted with AES-256-GCM, under a key that isn't in the database. They're deleted after 7 days. |
| Reading our logs | They hold ids, never message text. |
| Changing the history | The app's database role can't update or delete audit events, and each one carries a hash of the one before it. |

## What this doesn't cover

- **An attacker on the server** has the encryption key and can read whatever is stored that day. Backups are copies of the server, key included, so the same goes for anyone who gets into our Azure account.
- **SSOJet and Agentboxd** are trusted. SSOJet could vouch for the wrong person. Agentboxd sees every email, though not what is sent on the site.
- **A dishonest guardian** can read the family's messages, name any relative and delete the family. The others get an email, but it isn't prevented.
- **A relative who is forced or tricked** into saying yes. The page shows them the original message, amount and address, and the parent is told to compare them.
- **A new relative** can answer as soon as they've joined. A waiting period would be safer.
- **One Agentboxd key** reads mail, sends it and manages inboxes, for the web app and the worker alike. Whoever gets hold of it can read the last 7 days of email.
- **A parent who doesn't ask us.** The card on the fridge is all we have against that.
