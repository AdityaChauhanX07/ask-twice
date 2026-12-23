export default function CheckNotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <p className="font-extrabold">Ask Twice</p>
      <h1 className="mt-8 mb-4 font-extrabold text-3xl leading-tight">
        This link isn’t for the account you signed in with
      </h1>
      <p>
        Sign out, then open the link from your email again and sign in with the address it was sent
        to. If it still doesn’t work, call the person who needs your answer.
      </p>
      <form method="post" action="/auth/logout" className="mt-6">
        <button type="submit" className="cursor-pointer font-semibold underline">
          Sign out
        </button>
      </form>
    </main>
  );
}
