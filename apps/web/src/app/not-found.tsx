import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="container section">
      <h1>Page not found.</h1>
      <p>The page you’re looking for isn’t here.</p>
      <Link className="button" href="/">
        Return to Civiq
      </Link>
    </main>
  );
}
