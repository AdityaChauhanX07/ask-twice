const escapeRegExp = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`);

/**
 * What a parent wrote, without our own letters quoted below it. The model would read an amount or a
 * "don't share any code" of ours as part of the message. Only letters we really sent are cut, word
 * for word, so a scammer can't hide a request by dressing it up as a quote.
 */
export function withoutQuotes(text: string, letters: string[], inboxAddress: string): string {
  // Mail apps introduce the quote with a line that has our address in it, such as "On Monday, Ask
  // Twice <sunita-482@homingbox.net> wrote:", and may break lines and add > anywhere after that.
  const introduction = String.raw`(?:^.*${escapeRegExp(inboxAddress)}.*\n[\s>]*)?`;
  return letters
    .reduce((rest, letter) => {
      const words = letter.trim().split(/\s+/).map(escapeRegExp).join(String.raw`[\s>]+`);
      return rest.replace(new RegExp(introduction + words, 'gm'), '');
    }, text)
    .trimEnd();
}
