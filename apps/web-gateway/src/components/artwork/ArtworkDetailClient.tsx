"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cartBeforeCheckout } from "@/lib/client/buy-now";
import {
  ArrowLeft,
  BadgeCheck,
  FileCheck,
  Flag,
  Heart,
  ShieldCheck,
  ShoppingBag,
  Sofa,
  Truck,
  View,
} from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Section } from "@/components/layout/Section";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Grid } from "@/components/layout/Grid";
import { ArtworkArViewer } from "@/components/artwork/ArtworkArViewer";
import { ArtworkArQrModal } from "@/components/artwork/ArtworkArQrModal";
import { ArtworkCard } from "@/components/artwork/ArtworkCard";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { PriceDisplay } from "@/components/artwork/PriceDisplay";
import { ExploreSwitch } from "@/components/artwork/ExploreSwitch";
import { VerificationBadge } from "@/components/artwork/VerificationBadge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn, formatPrice, loginHref } from "@/lib/utils";
import { artworkAspect } from "@/lib/artwork-aspect";
import { useAuth, useCart, useSaved } from "@/lib/client/hooks";
import { apiFetch, requestError } from "@/lib/client/api";
import { isAiLabelled } from "@atelier/contracts";
import type { Artist, Artwork } from "@/types";
import { FollowButton } from "@/components/artist/FollowButton";
import { rememberArtwork } from "@/lib/client/taste-signals";

/** Etsy-style "Report this item" — sits right under the artwork, open to
 * any visitor regardless of whether they've ever bought anything, unlike
 * the post-purchase complaint form on the orders page. */
function ReportArtworkForm({ artworkId, onRequireAuth }: { artworkId: string; onRequireAuth: () => boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (submitted) {
    return <p className="text-caption text-success-foreground">Thanks — our team will take a look.</p>;
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          if (!onRequireAuth()) return;
          setOpen(true);
        }}
        className="focus-ring inline-flex items-center gap-1.5 rounded-sm text-caption text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
      >
        <Flag className="size-3.5" />
        Report this item
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        placeholder="What's wrong with this listing? (e.g. copyright, misleading, inappropriate…)"
        className="focus-ring w-full rounded-md border border-border bg-surface px-3 py-2 text-body-sm text-foreground placeholder:text-subdued"
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!reason.trim() || submitting}
          onClick={async () => {
            setSubmitting(true);
            const failed = await requestError(
              apiFetch(`/api/artworks/${encodeURIComponent(artworkId)}/complaints`, {
                method: "POST",
                body: JSON.stringify({ reason: reason.trim() }),
              }),
              "Couldn't send the report. Please try again.",
            );
            setSubmitting(false);
            setError(failed);
            if (!failed) setSubmitted(true);
          }}
        >
          {submitting ? "Submitting…" : "Submit report"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
    </div>
  );
}

interface ArtworkDetailClientProps {
  artwork: Artwork;
  artist: Artist | null;
  related: Artwork[];
}

export function ArtworkDetailClient({ artwork, artist, related }: ArtworkDetailClientProps) {
  const router = useRouter();
  const lastViewedArtworkId = useRef<string | null>(null);
  const { currentUser } = useAuth();
  const { cartArtworkIds, addToCart } = useCart();
  const { isSaved, toggleSaved } = useSaved();
  const [showAr, setShowAr] = useState(false);
  const [showArQrModal, setShowArQrModal] = useState(false);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);
  const arPanel = useRef<HTMLDivElement>(null);

  // Scanning the AR QR code lands here with ?ar=1 (see ArtworkArViewer /
  // /api/artworks/[id]/ar-link) — open the panel immediately so the phone
  // shows the AR button without an extra tap. Read from window.location
  // rather than useSearchParams() so this component doesn't need a
  // Suspense boundary just for a one-time initial check.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("ar") === "1") setShowAr(true);
  }, []);

  // The panel sits below the buttons: bring it into view so the tap visibly does something.
  useEffect(() => {
    if (showAr) arPanel.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [showAr]);

  // A touch device is already the phone the QR code would send you to, so it opens the AR panel itself.
  function openAr() {
    if (window.matchMedia("(pointer: coarse)").matches) setShowAr(true);
    else setShowArQrModal(true);
  }

  // AI-labelled works are display-only: no price, no purchase, no cart.
  const forViewing = isAiLabelled(artwork);
  const available = artwork.availability === "available";
  const inCart = cartArtworkIds.includes(artwork.id);
  const saved = isSaved(artwork.id);

  useEffect(() => {
    if (lastViewedArtworkId.current === artwork.id) return;
    lastViewedArtworkId.current = artwork.id;
    rememberArtwork("view", artwork.id);
    void fetch(`/api/artworks/${encodeURIComponent(artwork.id)}/view`, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
    }).catch(() => {
      // View tracking is best-effort and must not block the artwork page.
    });
  }, [artwork.id]);

  function requireAuth(action: () => void) {
    if (!currentUser) {
      router.push(loginHref(`/artworks/${artwork.id}`));
      return;
    }
    action();
  }

  async function purchase() {
    setBuyError(null);
    // Only buyer accounts have a cart: say so instead of showing the API's "Forbidden: requires buyer role".
    if (currentUser && currentUser.role !== "buyer") {
      setBuyError("Only buyer accounts can purchase artworks. Sign in with a buyer account to buy this work.");
      return;
    }
    setBuying(true);
    try {
      const problem = await cartBeforeCheckout(inCart, () => addToCart(artwork.id));
      if (problem) {
        setBuyError(problem);
        setBuying(false);
        return;
      }
      router.push("/checkout"); // stays "buying" until the page changes, so a second click cannot start another
      setTimeout(() => setBuying(false), 10_000); // if the page never changes (a failed navigation), the button comes back
    } catch {
      setBuyError("Couldn't start checkout. Please try again.");
      setBuying(false);
    }
  }

  function ensureAuth(): boolean {
    if (!currentUser) {
      router.push(loginHref(`/artworks/${artwork.id}`));
      return false;
    }
    return true;
  }

  return (
    <>
      <PageContainer className="py-8">
        <Link
          href="/artworks"
          className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Back to artworks
        </Link>

        <div className="mt-8 grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          {/* Image */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <div
              className={cn(
                "relative w-full overflow-hidden rounded-xl bg-muted",
                artworkAspect(artwork.orientation),
              )}
            >
              <ArtworkImage
                src={artwork.imageUrl}
                alt={`${artwork.title} by ${artwork.artist}`}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>

          {/* Purchase / details panel */}
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <VerificationBadge
                verificationStatus={artwork.verificationStatus}
                editionType={artwork.editionType}
              />
              <ExploreSwitch artwork={artwork} />
            </div>
            <h1 className="mt-4 font-display text-h1 text-foreground">{artwork.title}</h1>
            <Link
              href={`/artists/${artwork.artistId}`}
              className="focus-ring inline-flex items-center gap-1.5 rounded-sm text-body text-muted-foreground transition-colors hover:text-foreground"
            >
              {artwork.artist}
              {artist?.verificationStatus === "verified" ? (
                <BadgeCheck className="size-4 text-success-foreground" aria-label="Verified artist" />
              ) : null}
            </Link>

            {forViewing ? (
              <div className="mt-5 flex items-center gap-3">
                <Badge variant="neutral">AI-generated</Badge>
                <span className="text-body-sm text-muted-foreground">For viewing only</span>
              </div>
            ) : (
              <div className="mt-5 flex items-baseline gap-3">
                <PriceDisplay price={artwork.price} currency={artwork.currency} originalPrice={artwork.originalPrice} discountPercent={artwork.discountPercent} className="text-h3" />
                <Badge variant={available ? "neutral" : "warning"} className="capitalize">
                  {artwork.availability}
                </Badge>
              </div>
            )}

            <dl className="mt-6 grid grid-cols-2 gap-y-3 border-y border-border py-5 text-body-sm">
              <MetaLabel label="Artwork type" value={artwork.medium} />
              <MetaLabel label="Dimensions" value={`${artwork.widthCm} × ${artwork.heightCm} cm`} />
              <MetaLabel label="Year" value={artwork.year > 0 ? String(artwork.year) : "Unknown"} />
              <MetaLabel
                label="Edition"
                value={artwork.editionType === "original" ? "Original" : "Limited edition"}
              />
            </dl>

            <p className="mt-6 whitespace-pre-line text-body text-muted-foreground">
              {artwork.description ??
                `${artwork.title} is a ${artwork.medium.toLowerCase()} work in a ${artwork.style
                  .join(", ")
                  .toLowerCase()} style, with a palette of ${artwork.dominantColors
                  .join(", ")
                  .toLowerCase()}.`}
            </p>

            {forViewing && (artwork.aiTool || artwork.aiPrompt) ? (
              <dl className="mt-6 grid gap-y-3 text-body-sm">
                {artwork.aiTool ? <MetaLabel label="Made with" value={artwork.aiTool} /> : null}
                {artwork.aiPrompt ? <MetaLabel label="Prompt" value={artwork.aiPrompt} /> : null}
              </dl>
            ) : null}

            <div className="mt-8 flex flex-col gap-3">
              {forViewing ? (
                <div className="rounded-lg border border-border bg-muted px-4 py-3 text-body-sm text-foreground">
                  This artwork was made with AI. It is shown in AI exhibitions for viewing and is not for sale.
                </div>
              ) : available ? (
                <>
                  <Button
                    size="lg"
                    className="w-full"
                    disabled={buying}
                    aria-busy={buying}
                    onClick={() => requireAuth(() => void purchase())}
                  >
                    {buying ? "Adding to cart…" : `Purchase — ${formatPrice(artwork.price, artwork.currency)}`}
                  </Button>
                  {buyError ? (
                    <p role="alert" className="rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground">
                      {buyError}
                    </p>
                  ) : null}
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      variant="outline"
                      disabled={inCart || buying}
                      onClick={() => requireAuth(() => addToCart(artwork.id))}
                    >
                      <ShoppingBag className="size-4" />
                      {inCart ? "In cart" : "Add to cart"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => requireAuth(() => toggleSaved(artwork.id))}
                    >
                      <Heart className={cn("size-4", saved && "fill-current text-destructive")} />
                      {saved ? "Saved" : "Save"}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-warning bg-warning-soft px-4 py-3 text-body-sm text-warning-foreground">
                  This artwork is now {artwork.availability === "sold" ? "sold" : "reserved"}.
                  {related.length > 0 ? " See similar artworks below." : ""}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Button asChild variant="outline" size="default">
                  <Link href={`/rooms?artwork=${artwork.id}`}>
                    <Sofa className="size-4" />
                    View in your room
                  </Link>
                </Button>
                <Button variant="outline" size="default" onClick={openAr}>
                  <View className="size-4" />
                  View in AR
                </Button>
              </div>
              {/* Opened by tapping View in AR on a touch device, or by the QR modal's link (?ar=1):
                  a real phone gets the actual camera-AR panel, not another QR. */}
              <div ref={arPanel}>
                {showAr ? <ArtworkArViewer artworkId={artwork.id} title={artwork.title} onClose={() => setShowAr(false)} /> : null}
              </div>
            </div>

            <ArtworkArQrModal artworkId={artwork.id} title={artwork.title} open={showArQrModal} onOpenChange={setShowArQrModal} />

            <div className="mt-8 space-y-4 rounded-lg border border-border bg-surface p-5">
              <InfoRow icon={<Truck className="size-4" />} title="Shipping">
                Ships in 3–5 business days from {artist?.location || "the studio"}. Insured,
                tracked, and framed-to-order.
              </InfoRow>
              <InfoRow icon={<ShieldCheck className="size-4" />} title="Authenticity">
                {artwork.verificationStatus === "verified"
                  ? "Includes a signed Certificate of Authenticity and verified artist profile."
                  : "Artist verification in progress. COA to follow on completion."}
              </InfoRow>
              {artwork.coaUrl ? (
                <InfoRow icon={<FileCheck className="size-4" />} title="Certificate of Authenticity">
                  <a
                    href={artwork.coaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="focus-ring underline underline-offset-2 hover:text-foreground"
                  >
                    View COA document
                  </a>
                </InfoRow>
              ) : null}
            </div>

            <div className="mt-4">
              <ReportArtworkForm artworkId={artwork.id} onRequireAuth={ensureAuth} />
            </div>
          </div>
        </div>
      </PageContainer>

      {/* Artist preview */}
      {artist ? (
        <Section spacing="compact">
          <PageContainer>
            <div className="grid items-center gap-8 rounded-xl border border-border bg-surface p-8 md:grid-cols-[auto_1fr_auto] md:p-10">
              <div className="relative size-24 overflow-hidden rounded-full bg-muted md:size-28">
                <ArtworkImage
                  src={artist.imageUrl}
                  alt={`Portrait of ${artist.displayName}`}
                  fill
                  sizes="112px"
                  className="object-cover"
                />
              </div>
              <div>
                <p className="eyebrow">About the artist</p>
                <h2 className="mt-2 font-display text-h2 text-foreground">{artist.displayName}</h2>
                <p className="mt-2 line-clamp-3 text-body text-muted-foreground">{artist.bio}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <FollowButton artistId={artist.id} />
                <Button asChild variant="outline">
                  <Link href={`/artists/${artist.id}`}>View profile</Link>
                </Button>
              </div>
            </div>
          </PageContainer>
        </Section>
      ) : null}

      {/* Related */}
      {related.length > 0 ? (
        <Section spacing="generous">
          <PageContainer>
            <SectionHeader
              eyebrow="Related"
              title="More of the same kind"
              description="Works of the same type, movement or subject, the closest in look first."
            />
            <Grid columns={3} className="mt-10">
              {related.map((relatedArtwork) => (
                <ArtworkCard key={relatedArtwork.id} artwork={relatedArtwork} />
              ))}
            </Grid>
          </PageContainer>
        </Section>
      ) : null}
    </>
  );
}

function MetaLabel({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-caption text-subdued">{label}</dt>
      <dd className="mt-0.5 text-body-sm text-foreground">{value}</dd>
    </div>
  );
}

function InfoRow({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
      <div>
        <p className="text-body-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-body-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}
