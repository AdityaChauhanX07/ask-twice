const pill =
  'inline-flex cursor-pointer items-center justify-center rounded-full text-center font-semibold leading-tight disabled:opacity-50';
const size = 'min-h-12 px-5.5 py-2 text-[1.0625rem]';

export const button = {
  main: `${pill} ${size} bg-ink text-white hover:bg-[#38362e]`,
  small: `${pill} min-h-10.5 px-4.5 text-base bg-ink text-white hover:bg-[#38362e]`,
  outline: `${pill} ${size} border-2 border-ink hover:bg-ink/8`,
  link: 'inline-flex min-h-11 cursor-pointer items-center text-left underline underline-offset-5 hover:decoration-2 disabled:opacity-50',
};
