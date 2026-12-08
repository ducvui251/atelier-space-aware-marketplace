"use client";

import { COLOR_PALETTE, normalizeColors } from "@/lib/artwork-filters";
import { MAX_DOMINANT_COLORS, canonicalStyles, isTechniqueStyle, mediumFromStyles, orientationFor, styleGroups } from "@/lib/artwork-options";
import * as React from "react";
import Image from "next/image";
import { Check, ImagePlus, ShieldAlert, ShieldCheck, ShieldQuestion, Sparkles } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { DEFAULT_AI_DETECT_THRESHOLD, IMAGE_UPLOAD_ALLOWED_MIME_TYPES, IMAGE_UPLOAD_MAX_BYTES } from "@atelier/contracts";
import type { Artwork } from "@/types";
import type { CreationMethod } from "@atelier/contracts";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ChipPicker } from "@/components/ui/chip-picker";
import { FilterSelect } from "@/components/ui/filter-select";
import { Field as BaseField } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export interface ArtworkFormInput {
  title: string;
  medium: string;
  widthCm: number;
  heightCm: number;
  price: number;
  currency: string;
  dominantColors: string[];
  style: string[];
  orientation: Artwork["orientation"];
  editionType: Artwork["editionType"];
  year: number;
  imageUrl: string;
  coaUrl?: string;
  description?: string;
  packageWeightGrams?: number;
  shippingMethod: Artwork["shippingMethod"];
  flatRateAmount?: number;
  creationMethod: CreationMethod;
  aiTool?: string;
  aiPrompt?: string;
  /** Signed result of the upload's AI checks; only present right after an image was uploaded in this form. */
  detectionToken?: string;
}

const artworkSchema = z
  .object({
    title: z.string().trim().min(1, "Required"),
    // Not asked for: the work's medium text is built from the artwork-type chips (see submit). Only an older artwork brings one in.
    medium: z.string().trim().optional(),
    widthCm: z.coerce.number().positive("Must be greater than 0"),
    heightCm: z.coerce.number().positive("Must be greater than 0"),
    // AI-generated works are display-only and carry no price; the refine below keeps it required for every other work.
    price: z.coerce.number().nonnegative("Can't be negative").optional().or(z.literal("")),
    creationMethod: z.enum(["human", "ai_generated", "ai_assisted"]),
    aiTool: z.string().trim().max(100).optional(),
    aiPrompt: z.string().trim().max(4000).optional(),
    currency: z.string().trim().min(1, "Required"),
    dominantColors: z.array(z.string()).min(1, "Pick at least one colour").max(MAX_DOMINANT_COLORS, `Pick up to ${MAX_DOMINANT_COLORS} colours`),
    style: z.array(z.string()),
    editionType: z.enum(["original", "limited-edition"]),
    year: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1),
    // Accepts both a fresh absolute upload URL and the relative paths
    // (e.g. "/img/met-import/...") that existing artworks were seeded
    // with — z.string().url() rejects the latter outright, which forced
    // an artist to pick a brand new image just to save an unrelated edit.
    imageUrl: z.string().trim().min(1, "Upload an image before saving").refine((value) => /^https?:\/\//.test(value) || value.startsWith("/"), "Upload an image before saving"),
    coaUrl: z.string().trim().url("Invalid URL").optional().or(z.literal("")),
    description: z.string().trim().optional(),
    packageWeightGrams: z.coerce.number().positive("Must be greater than 0").optional().or(z.literal("")),
    shippingMethod: z.enum(["calculated", "flat_rate"]),
    flatRateAmount: z.coerce.number().nonnegative("Can't be negative").optional().or(z.literal("")),
  })
  .superRefine((data, context) => {
    if (!data.style.some(isTechniqueStyle) && !data.medium) context.addIssue({ code: "custom", path: ["style"], message: "Pick what kind of artwork this is" });
    if (data.creationMethod === "ai_generated") {
      if (!data.aiTool?.trim()) context.addIssue({ code: "custom", path: ["aiTool"], message: "Tell us which AI tool made this image" });
      if (!data.aiPrompt?.trim()) context.addIssue({ code: "custom", path: ["aiPrompt"], message: "Tell us the prompt you used" });
      return;
    }
    if (!(Number(data.price) > 0)) context.addIssue({ code: "custom", path: ["price"], message: "Must be greater than 0" });
    if (data.shippingMethod === "flat_rate" && (data.flatRateAmount === undefined || data.flatRateAmount === "")) {
      context.addIssue({ code: "custom", path: ["flatRateAmount"], message: "Set a flat shipping amount, or switch to calculated" });
    }
  });

/** Which artwork types a list of styles holds, as one comparable text. */
const typesOf = (styles: string[]) => canonicalStyles(styles).filter(isTechniqueStyle).sort().join("|");

type ArtworkFormInputValues = z.input<typeof artworkSchema>;
type ArtworkFormValues = z.output<typeof artworkSchema>;

interface ArtworkFormProps {
  initial?: Artwork;
  submitLabel?: string;
  onSubmit?: (input: ArtworkFormInput) => Promise<{ error: string } | { success: true; id?: string }>;
  onSuccess?: () => void;
  /**
   * Renders the exact same field layout the artist fills in, disabled and
   * with no submit button — the admin "view in detail" destination, so an
   * admin reviewing a submission sees precisely what the artist saw/typed
   * (including fields the curated summary page doesn't surface, like the
   * COA URL) instead of a second, differently-shaped read-out of the data.
   */
  readOnly?: boolean;
}

export function ArtworkForm({ initial, submitLabel, onSubmit, onSuccess, readOnly = false }: ArtworkFormProps) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [aiCheck, setAiCheck] = React.useState<{ score?: number; metadataHit: boolean } | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ArtworkFormInputValues, unknown, ArtworkFormValues>({
    resolver: zodResolver(artworkSchema),
    defaultValues: initial
      ? {
          title: initial.title,
          medium: initial.medium,
          widthCm: initial.widthCm,
          heightCm: initial.heightCm,
          price: initial.price,
          currency: initial.currency,
          dominantColors: initial.dominantColors,
          style: canonicalStyles(initial.style),
          editionType: initial.editionType,
          year: initial.year,
          imageUrl: initial.imageUrl,
          coaUrl: initial.coaUrl ?? "",
          description: initial.description ?? "",
          packageWeightGrams: initial.packageWeightGrams ?? "",
          shippingMethod: initial.shippingMethod,
          flatRateAmount: initial.flatRateAmount ?? "",
          creationMethod: initial.creationMethod ?? "human",
          aiTool: initial.aiTool ?? "",
          aiPrompt: initial.aiPrompt ?? "",
        }
      : {
          creationMethod: "human",
          currency: "USD",
          dominantColors: [],
          style: [],
          editionType: "original",
          year: new Date().getFullYear(),
          shippingMethod: "calculated",
        },
  });

  const shippingMethod = watch("shippingMethod");
  const editionType = watch("editionType");
  const styles = watch("style") ?? [];
  const groups = styleGroups(initial?.style ?? []);
  // The two style pickers share one list; each only changes its own group's styles.
  const setGroup = (group: string[]) => (picked: string[]) => setValue("style", [...styles.filter((style) => !group.includes(style)), ...picked], { shouldValidate: true });
  const shape = orientationFor(Number(watch("widthCm")), Number(watch("heightCm")));
  const sizeKnown = Number(watch("widthCm")) > 0 && Number(watch("heightCm")) > 0;
  const creationMethod = watch("creationMethod");
  const isAiGenerated = creationMethod === "ai_generated";
  // Signed result of the last upload's AI checks; the server, not this form, decides what it means.
  const detectionToken = React.useRef<string | undefined>(undefined);
  // The classifier's guesses for the last upload. Nothing is picked until the artist presses one.
  const [styleSuggestions, setStyleSuggestions] = React.useState<{ style: string; confidence: number }[]>([]);

  const [genreSuggestions, setGenreSuggestions] = React.useState<{ genre: string; confidence: number }[]>([]);

  // The picture's own width/height, so the frame takes its shape instead of padding a landscape work inside a tall box.
  const [preview, setPreview] = React.useState<{ url: string; ratio: number } | null>(null);
  const imageUrl = watch("imageUrl");
  const ratio = preview && preview.url === imageUrl ? preview.ratio : 3 / 4;

  const [techniqueSuggestions, setTechniqueSuggestions] = React.useState<{ technique: string; confidence: number }[]>([]);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadError(null);
    setAiCheck(null);
    setStyleSuggestions([]);
    setGenreSuggestions([]);
    setTechniqueSuggestions([]);
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/uploads/image", { method: "POST", body });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setUploadError(typeof data?.error === "string" ? data.error : "Image upload failed");
        return;
      }
      setValue("imageUrl", data.url, { shouldValidate: true });
      detectionToken.current = typeof data.detectionToken === "string" ? data.detectionToken : undefined;
      setAiCheck({ score: typeof data.aiScore === "number" ? data.aiScore : undefined, metadataHit: data.aiMetadataHit === true });
      setStyleSuggestions(Array.isArray(data.styleSuggestions) ? data.styleSuggestions : []);
      setGenreSuggestions(Array.isArray(data.genreSuggestions) ? data.genreSuggestions : []);
      setTechniqueSuggestions(Array.isArray(data.techniqueSuggestions) ? data.techniqueSuggestions : []);
      if (Array.isArray(data.dominantColors) && data.dominantColors.length) setValue("dominantColors", normalizeColors(data.dominantColors.join(", ")).colors.slice(0, MAX_DOMINANT_COLORS), { shouldValidate: true });
    } catch {
      setUploadError("Image upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function submit(values: ArtworkFormValues) {
    setFormError(null);
    setSubmitting(true);
    const aiOnly = values.creationMethod === "ai_generated";
    const input: ArtworkFormInput = {
      title: values.title,
      // Built from the artwork-type chips; an older artwork whose types were left alone keeps the text it already had.
      medium: initial && typesOf(values.style) === typesOf(initial.style) ? initial.medium : mediumFromStyles(values.style) || initial?.medium || "",
      widthCm: values.widthCm,
      heightCm: values.heightCm,
      // An AI-generated work is display-only: no price, edition or shipping.
      price: aiOnly ? 0 : Number(values.price),
      currency: values.currency,
      dominantColors: values.dominantColors,
      style: values.style,
      orientation: orientationFor(values.widthCm, values.heightCm),
      editionType: aiOnly ? "original" : values.editionType,
      year: values.year,
      imageUrl: values.imageUrl,
      coaUrl: values.coaUrl || undefined,
      description: values.description || undefined,
      packageWeightGrams: aiOnly ? undefined : values.packageWeightGrams || undefined,
      shippingMethod: aiOnly ? "calculated" : values.shippingMethod,
      flatRateAmount: !aiOnly && values.shippingMethod === "flat_rate" ? (values.flatRateAmount || undefined) : undefined,
      creationMethod: values.creationMethod,
      aiTool: values.creationMethod === "human" ? undefined : values.aiTool || undefined,
      aiPrompt: values.creationMethod === "human" ? undefined : values.aiPrompt || undefined,
      detectionToken: detectionToken.current,
    };
    try {
      if (!onSubmit) return;
      const result = await onSubmit(input);
      if ("error" in result) {
        setFormError(result.error);
        return;
      }
      onSuccess?.();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={readOnly ? (e) => e.preventDefault() : handleSubmit(submit)}
      onKeyDown={(e) => {
        // Enter inside a text/number field submits the form natively;
        // require the actual Save/Create button so a stray Enter (e.g.
        // while typing dominant colors) can't fire an early submit.
        if (e.key === "Enter" && e.target instanceof HTMLElement && e.target.tagName !== "TEXTAREA") {
          e.preventDefault();
        }
      }}
      className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,44rem)_24rem] lg:justify-center"
    >
      {formError ? (
        <p
          role="alert"
          className="rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground lg:col-span-2"
        >
          {formError}
        </p>
      ) : null}

      {/* A native <fieldset disabled> greys out and disables every
          descendant control in one shot — no per-field readOnly prop
          needed. `display: contents` keeps it invisible to the form's own
          grid layout, so the two divs below become direct grid children. */}
      <fieldset disabled={readOnly} className="contents">
      <div className="flex min-w-0 flex-col gap-6">
      <Section title="About the work">
      <Field group label="How was this made? *" error={errors.creationMethod?.message}>
        <FilterSelect
          ariaLabel="How was this made"
          value={creationMethod}
          onChange={(next) => setValue("creationMethod", next, { shouldValidate: true })}
          options={[
            { value: "human", label: "I made it myself (painted, drawn, photographed)" },
            { value: "ai_assisted", label: "Made with AI assistance (I edited or painted over it)" },
            { value: "ai_generated", label: "Generated by AI (ChatGPT, Gemini, Midjourney…)" },
          ]}
        />
      </Field>
      {isAiGenerated ? (
        <>
          <p className="rounded-md border border-border bg-muted px-3 py-2 text-body-sm text-foreground">
            AI-generated works are shown in AI exhibitions only and are not for sale, so there is no price or shipping to set.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="AI tool *" error={errors.aiTool?.message}>
              <Input {...register("aiTool")} placeholder="ChatGPT, Gemini, Midjourney…" className={cn(errors.aiTool && "border-destructive")} />
            </Field>
          </div>
          <Field label="Prompt you used *" error={errors.aiPrompt?.message}>
            <textarea
              {...register("aiPrompt")}
              rows={3}
              placeholder="Paste the prompt. We check that it describes the image."
              className={cn("focus-ring w-full rounded-md border border-border bg-surface px-4 py-2.5 text-body text-foreground", errors.aiPrompt && "border-destructive")}
            />
          </Field>
        </>
      ) : null}
        <Field label="Title *" error={errors.title?.message}>
          <Input {...register("title")} className={cn(errors.title && "border-destructive")} />
        </Field>
        <Field label="Description (optional)" error={errors.description?.message}>
          <textarea
            {...register("description")}
            rows={4}
            className="focus-ring w-full rounded-md border border-border bg-surface px-4 py-2.5 text-body text-foreground"
          />
        </Field>
      </Section>

      <Section title="Classification" hint="Colours and AI suggestions are filled in from your image. Check them and change anything that is wrong.">
      <Field group boxed picked={styles.filter((style) => groups.technique.includes(style))} label="Artwork type * (pick all that apply)" error={errors.style?.message}>
        <SuggestedChips
          label="Artwork type"
          suggestionsLabel="AI artwork type suggestions"
          suggestions={techniqueSuggestions.map(({ technique, confidence }) => ({ value: technique, confidence }))}
          options={groups.technique}
          styles={styles}
          setGroup={setGroup}
          startOpen={readOnly}
          invalid={Boolean(errors.style)}
        />
      </Field>

      <Field group boxed picked={styles.filter((style) => groups.subject.includes(style))} label="Subject (optional)">
        <SuggestedChips
          label="Subject"
          suggestionsLabel="AI genre suggestions"
          suggestions={genreSuggestions.map(({ genre, confidence }) => ({ value: genre, confidence }))}
          options={groups.subject}
          styles={styles}
          setGroup={setGroup}
          startOpen={readOnly}
        />
      </Field>

      <Field group boxed picked={styles.filter((style) => groups.movement.includes(style))} label="Art movement (optional)">
        <SuggestedChips
          label="Art movement"
          suggestionsLabel="AI art movement suggestions"
          suggestions={styleSuggestions.map(({ style, confidence }) => ({ value: style, confidence }))}
          options={groups.movement}
          styles={styles}
          setGroup={setGroup}
          startOpen={readOnly}
        />
      </Field>

      <Field group boxed label={`Dominant colors * (found from your image; up to ${MAX_DOMINANT_COLORS})`} error={errors.dominantColors?.message}>
        <ChipPicker
          label="Dominant colors"
          options={COLOR_PALETTE.map(([name, hex]) => ({ value: name, swatch: hex }))}
          value={watch("dominantColors") ?? []}
          onChange={(next) => setValue("dominantColors", next, { shouldValidate: true })}
          max={MAX_DOMINANT_COLORS}
          invalid={Boolean(errors.dominantColors)}
        />
      </Field>

      </Section>

      <Section title="Size and edition">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Width (cm) *" error={errors.widthCm?.message}>
            <Input type="number" step="0.01" {...register("widthCm")} className={cn(errors.widthCm && "border-destructive")} />
          </Field>
          <Field label="Height (cm) *" error={errors.heightCm?.message}>
            <Input type="number" step="0.01" {...register("heightCm")} className={cn(errors.heightCm && "border-destructive")} />
          </Field>
          <Field label="Year *" error={errors.year?.message}>
            <Input type="number" step="1" {...register("year")} className={cn(errors.year && "border-destructive")} />
          </Field>
        </div>
        <p className="text-caption text-muted-foreground">
          Shape: {sizeKnown ? <span className="capitalize text-foreground">{shape}</span> : "set by width and height"}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {isAiGenerated ? null : (
            <Field group label="Edition *" error={errors.editionType?.message}>
              <FilterSelect
                ariaLabel="Edition"
                value={editionType}
                onChange={(next) => setValue("editionType", next, { shouldValidate: true })}
                options={[
                  { value: "original", label: "Original" },
                  { value: "limited-edition", label: "Limited edition" },
                ]}
              />
            </Field>
          )}
          <Field label="Certificate of Authenticity URL (optional)" error={errors.coaUrl?.message}>
            <Input {...register("coaUrl")} placeholder="https://…" />
          </Field>
        </div>
      </Section>

      {isAiGenerated ? null : (
        <Section title="Price and shipping">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Price (USD) *" error={errors.price?.message}>
              <Input type="number" step="0.01" {...register("price")} className={cn(errors.price && "border-destructive")} />
            </Field>
            <Field label="Packed weight (grams)" error={errors.packageWeightGrams?.message}>
              <Input type="number" step="0.01" {...register("packageWeightGrams")} placeholder="e.g. 1500" />
            </Field>
            <Field group label="Shipping method *" error={errors.shippingMethod?.message}>
              <FilterSelect
                ariaLabel="Shipping method"
                value={shippingMethod}
                onChange={(next) => setValue("shippingMethod", next, { shouldValidate: true })}
                options={[
                  { value: "calculated", label: "Calculated (weight & destination)" },
                  { value: "flat_rate", label: "Flat rate (you set the amount)" },
                ]}
              />
            </Field>
            {shippingMethod === "flat_rate" ? (
              <Field label="Flat shipping amount *" error={errors.flatRateAmount?.message}>
                <Input type="number" step="0.01" {...register("flatRateAmount")} />
              </Field>
            ) : null}
          </div>
        </Section>
      )}

      {readOnly ? null : (
        <Button type="submit" className="w-fit" disabled={submitting || uploading}>
          {submitting ? "Saving…" : submitLabel}
        </Button>
      )}
      </div>

      {/* The picture stays in view while the artist scrolls, so labels can be checked against it. */}
      <div className="order-first flex flex-col items-center gap-3 lg:sticky lg:top-6 lg:order-none lg:self-start">
        {/* One label around frame and button: pressing the picture area opens the file picker too. */}
        <label className="group flex w-full max-w-96 shrink-0 cursor-pointer flex-col items-center gap-3">
          <span className="block w-full rounded-lg border border-border bg-surface p-3 shadow-md transition-colors duration-normal group-hover:border-border-strong">
            {/* Never taller than 60% of the screen, so a tall work still leaves the button in view. */}
            <span className="relative mx-auto block overflow-hidden rounded-sm bg-muted" style={{ aspectRatio: ratio, maxWidth: `calc(60vh * ${ratio})` }}>
              {imageUrl ? (
                <Image
                  src={imageUrl}
                  alt="Artwork preview"
                  fill
                  sizes="384px"
                  className="object-contain"
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (naturalWidth && naturalHeight) setPreview({ url: imageUrl, ratio: naturalWidth / naturalHeight });
                  }}
                />
              ) : (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-border-strong px-4 text-center">
                  <ImagePlus className="size-8 text-muted-foreground" aria-hidden />
                  <span className="text-body-sm text-foreground">Upload a picture of your work</span>
                  <span className="text-caption text-muted-foreground">JPG, PNG, WEBP or AVIF, up to {IMAGE_UPLOAD_MAX_BYTES / 1_000_000} MB</span>
                </span>
              )}
            </span>
          </span>
          <span className="focus-ring w-fit rounded-md border border-border bg-surface px-4 py-2 text-body-sm font-medium text-foreground transition-colors duration-normal group-hover:bg-muted">
            {uploading ? "Uploading and checking image…" : imageUrl ? "Replace image" : "Choose image"}
          </span>
          <input
            type="file"
            accept={IMAGE_UPLOAD_ALLOWED_MIME_TYPES.join(",")}
            onChange={handleFileChange}
            disabled={uploading}
            className="sr-only"
          />
        </label>
        <input type="hidden" {...register("imageUrl")} />
        <input type="hidden" {...register("currency")} />
        {!readOnly && creationMethod !== "ai_generated" && aiCheck ? <ArtworkAiCheckResult result={aiCheck} /> : null}
        {errors.imageUrl?.message ?? uploadError ? (
          <p role="alert" className="text-caption text-destructive">
            {errors.imageUrl?.message ?? uploadError}
          </p>
        ) : null}
      </div>
      </fieldset>
    </form>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border p-4 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="eyebrow text-foreground">{title}</h2>
        {hint ? <p className="text-caption text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** The classifier's guesses with their match scores. Pressing one picks it; nothing is picked on its own. */
function Suggestions({
  label,
  suggestions,
  styles,
  setGroup,
}: {
  label: string;
  suggestions: { value: string; confidence: number }[];
  styles: string[];
  setGroup: (group: string[]) => (picked: string[]) => void;
}) {
  const suggested = suggestions.map((suggestion) => suggestion.value);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-accent/60 bg-accent/10 p-3">
      <p role="status" className="flex items-center gap-2 text-body-sm font-medium text-foreground">
        <Sparkles className="size-4 shrink-0 text-accent" aria-hidden />
        AI suggestions
        <span className="text-caption font-normal text-muted-foreground">match score, may be wrong · press one to use it</span>
      </p>
      <ChipPicker
        tone="suggested"
        label={label}
        options={suggestions.map(({ value, confidence }) => ({ value, label: `${value} · ${Math.round(confidence * 100)}%` }))}
        value={styles.filter((style) => suggested.includes(style))}
        onChange={setGroup(suggested)}
      />
    </div>
  );
}

/**
 * The classifier's guesses first, then the full list folded away: dozens of chips open at once buried the rest of the form.
 * The list starts open when the work already carries one of its labels, so a saved choice is never hidden.
 */
function SuggestedChips({
  label,
  suggestionsLabel,
  suggestions,
  options,
  styles,
  setGroup,
  startOpen,
  invalid,
}: {
  label: string;
  suggestionsLabel: string;
  suggestions: { value: string; confidence: number }[];
  options: string[];
  styles: string[];
  setGroup: (group: string[]) => (picked: string[]) => void;
  startOpen: boolean;
  invalid?: boolean;
}) {
  const picked = styles.filter((style) => options.includes(style));
  const [open, setOpen] = React.useState(startOpen || picked.length > 0);
  // A required field left empty must show what there is to pick.
  React.useEffect(() => {
    if (invalid) setOpen(true);
  }, [invalid]);
  return (
    <div className="flex flex-col gap-2">
      {suggestions.length ? <Suggestions label={suggestionsLabel} suggestions={suggestions} styles={styles} setGroup={setGroup} /> : null}
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="focus-ring w-fit cursor-pointer rounded-md border border-border px-3 py-2 text-body-sm text-muted-foreground hover:text-foreground">
          All {options.length} options
        </summary>
        <div className="mt-3">
          <ChipPicker label={label} options={options.map((value) => ({ value }))} value={picked} onChange={setGroup(options)} invalid={invalid} />
        </div>
      </details>
    </div>
  );
}

/** Show what was checked without treating a detector score as a final verdict. */
export function ArtworkAiCheckResult({ result }: { result: { score?: number; metadataHit: boolean } }) {
  const percent = result.score === undefined ? undefined : Math.round(result.score * 100);
  const state = result.metadataHit || (result.score ?? 0) >= DEFAULT_AI_DETECT_THRESHOLD ? "warning" : percent === undefined ? "unknown" : "clear";
  const { Icon, title, box, ink, bar } = {
    warning: { Icon: ShieldAlert, title: result.metadataHit ? "AI marker found" : "Possibly AI-generated", box: "border-destructive bg-destructive-soft", ink: "text-destructive-foreground", bar: "bg-destructive" },
    clear: { Icon: ShieldCheck, title: "Low chance of AI generation", box: "border-success bg-success-soft", ink: "text-success-foreground", bar: "bg-success" },
    unknown: { Icon: ShieldQuestion, title: "Not checked", box: "border-border bg-surface", ink: "text-muted-foreground", bar: "bg-border" },
  }[state];
  return (
    <div role="status" className={cn("flex w-full max-w-96 flex-col gap-2 rounded-lg border p-4", box)}>
      <div className={cn("flex items-center gap-2", ink)}>
        <Icon className="size-5 shrink-0" aria-hidden />
        <p className="text-body-sm font-semibold">{title}</p>
        {percent !== undefined && !result.metadataHit ? <span className="ml-auto text-h3 font-semibold tabular-nums">{percent}%</span> : null}
      </div>
      {percent !== undefined && !result.metadataHit ? (
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className={cn("h-full rounded-full", bar)} style={{ width: `${percent}%` }} />
        </div>
      ) : null}
      <p className="text-caption text-muted-foreground">
        {result.metadataHit
          ? "AI check: the image contains an AI-generation marker. The artwork will be flagged for review when you save it."
          : percent !== undefined
            ? `AI check complete: the detector estimates ${percent}% likelihood of AI generation. The result will be considered when you save the artwork.`
            : "AI check unavailable. The image was uploaded, but could not be checked by the detector. Try replacing the image to check it again."}
      </p>
    </div>
  );
}

/**
 * A plain control is named by wrapping it in its label (the shared Field). A group of buttons (chips, dropdown) is not
 * wrapped, or a click on the label would press its first button: it is a labelled group instead.
 */
function Field({ label, error, children, group, boxed, picked }: { label: string; error?: string; children: React.ReactNode; group?: boolean; boxed?: boolean; picked?: string[] }) {
  const id = React.useId();
  if (!group) return <BaseField label={label} error={error}>{children}</BaseField>;
  return (
    <div role="group" aria-labelledby={id} className={cn("flex flex-col gap-1.5", boxed && "gap-3 rounded-lg border border-border bg-surface/60 p-4", boxed && error && "border-destructive")}>
      <span id={id} className={cn("text-label text-foreground", boxed && "border-b border-border pb-2 text-body font-semibold")}>{label}</span>
      {picked?.length ? (
        <p className="flex items-center gap-2 text-body-sm text-foreground">
          <Check className="size-4 shrink-0" aria-hidden />
          Selected: {picked.join(", ")}
        </p>
      ) : null}
      {children}
      {error ? (
        <p role="alert" className="text-caption text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
