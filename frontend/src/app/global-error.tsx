"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html>
      <body>
        <div style={{ padding: "2rem", fontFamily: "monospace", color: "#e6edf3", background: "#0d1117" }}>
          <h2>Something went wrong!</h2>
          <button onClick={() => reset()} style={{ cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
