import { fetchAnonymousMemberWriting, publicWritingPath, type PublicWritingPiece } from "@mixtape/api/clients/public/publicApi";
import { buildApiUrl } from "@mixtape/api/lib/axiosInstance";
import { notFound, redirect } from "next/navigation";
import { PieceBody } from "@/app/(main)/(group-landing)/groups/[slug]/reading/[articleSlug]/PieceBody";

export default async function MemberReadingPage({
  params,
}: {
  params: Promise<{ username: string; pieceId: string }>;
}) {
  const { username, pieceId: slugOrLegacyId } = await params;
  const catalog = await fetchAnonymousMemberWriting(username);
  const entry = catalog?.find(piece => !piece.sponsor_group && piece.slug === slugOrLegacyId)
    ?? catalog?.find(piece => piece.id === slugOrLegacyId);
  if (!entry) notFound();
  if (entry.sponsor_group || entry.slug !== slugOrLegacyId) redirect(publicWritingPath(username, entry));

  const query = new URLSearchParams({ owner: username });
  const response = await fetch(
    buildApiUrl(`/api/public/sites/writing/${encodeURIComponent(entry.id)}?${query}`),
    { credentials: "omit", cache: "no-store" },
  );
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("Could not load the published piece.");
  const piece: PublicWritingPiece = await response.json();

  return (
    <article className="mrp-piece" style={{ maxWidth: "70ch", margin: "0 auto", padding: "3rem 1.25rem" }}>
      <header className="mrp-header" style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "2.5rem", lineHeight: 1.15, fontWeight: 600 }}>{piece.title}</h1>
        <p style={{ marginTop: "0.75rem" }}>By {piece.author.display_name}</p>
      </header>
      {piece.body_json && <PieceBody body_json={piece.body_json} />}
    </article>
  );
}
