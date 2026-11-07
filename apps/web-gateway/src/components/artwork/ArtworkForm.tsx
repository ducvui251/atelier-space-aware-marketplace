"use client";

import { COLOR_PALETTE, normalizeColors } from "@/lib/artwork-filters";
import { MAX_DOMINANT_COLORS, canonicalStyles, isTechniqueStyle, mediumFromStyles, orientationFor, styleGroups } from "@/lib/artwork-options";
import * as React from "react";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { IMAGE_UPLOAD_ALLOWED_MIME_TYPES } from "@atelier/contracts";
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

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadError(null);
    setAiCheck(null);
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
      className="grid gap-x-10 gap-y-4 lg:grid-cols-[1fr_420px]"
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
      <div className="flex max-w-2xl flex-col gap-4">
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
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Title *" error={errors.title?.message}>
            <Input {...register("title")} className={cn(errors.title && "border-destructive")} />
          </Field>
        </div>
        <Field label="Width (cm) *" error={errors.widthCm?.message}>
          <Input type="number" step="0.01" {...register("widthCm")} className={cn(errors.widthCm && "border-destructive")} />
        </Field>
        <Field label="Height (cm) *" error={errors.heightCm?.message}>
          <Input type="number" step="0.01" {...register("heightCm")} className={cn(errors.heightCm && "border-destructive")} />
        </Field>
        {isAiGenerated ? null : (
          <>
            <Field label="Price (USD) *" error={errors.price?.message}>
              <Input type="number" step="0.01" {...register("price")} className={cn(errors.price && "border-destructive")} />
            </Field>
          </>
        )}
        <Field label="Year *" error={errors.year?.message}>
          <Input type="number" step="1" {...register("year")} className={cn(errors.year && "border-destructive")} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-label text-foreground">Shape</span>
          <p className="flex h-11 items-center text-body text-muted-foreground">
            {sizeKnown ? <span className="capitalize">{shape}</span> : "Set by width and height"}
          </p>
        </div>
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
      </div>

      <Field group label={`Dominant colors * (found from your image; up to ${MAX_DOMINANT_COLORS})`} error={errors.dominantColors?.message}>
        <ChipPicker
          label="Dominant colors"
          options={COLOR_PALETTE.map(([name, hex]) => ({ value: name, swatch: hex }))}
          value={watch("dominantColors") ?? []}
          onChange={(next) => setValue("dominantColors", next, { shouldValidate: true })}
          max={MAX_DOMINANT_COLORS}
          invalid={Boolean(errors.dominantColors)}
        />
      </Field>

      <Field group label="Artwork type * (pick all that apply)" error={errors.style?.message}>
        <ChipPicker
          label="Artwork type"
          options={groups.technique.map((value) => ({ value }))}
          value={styles.filter((style) => groups.technique.includes(style))}
          onChange={setGroup(groups.technique)}
          invalid={Boolean(errors.style)}
        />
      </Field>

      <Field group label="Subject (optional)">
        <ChipPicker
          label="Subject"
          options={groups.subject.map((value) => ({ value }))}
          value={styles.filter((style) => groups.subject.includes(style))}
          onChange={setGroup(groups.subject)}
        />
      </Field>

      {isAiGenerated ? null : (
        <>
          <p className="eyebrow mt-2">Shipping</p>
          <div className="grid gap-4 sm:grid-cols-2">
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
        </>
      )}

      <Field label="Certificate of Authenticity URL (optional)" error={errors.coaUrl?.message}>
        <Input {...register("coaUrl")} placeholder="https://…" />
      </Field>

      <Field label="Description (optional)" error={errors.description?.message}>
        <textarea
          {...register("description")}
          rows={4}
          className="focus-ring w-full rounded-md border border-border bg-surface px-4 py-2.5 text-body text-foreground"
        />
      </Field>
      </div>

      <div className="order-first flex flex-col items-center gap-3 lg:order-none lg:h-full lg:justify-center">
        {/* Gallery frame: a blank "canvas" placeholder sits inside the
            frame until the artist picks a file, so the new image slots
            into the same frame rather than appearing in a bare box. */}
        <div className="w-full max-w-96 shrink-0 rounded-sm border-[8px] border-accent bg-accent p-1.5 shadow-md">
          <div className="relative aspect-[3/4] overflow-hidden bg-surface p-1.5">
            <div className="relative h-full w-full overflow-hidden rounded-[1px] bg-muted">
              {watch("imageUrl") ? (
                <Image src={watch("imageUrl")} alt="Artwork preview" fill sizes="384px" className="object-cover" />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-muted via-border to-border-strong">
                  <div className="absolute inset-0 bg-gradient-to-tr from-primary/25 via-transparent to-transparent" />
                </div>
              )}
            </div>
          </div>
        </div>
        <label className="focus-ring w-fit cursor-pointer rounded-md border border-border bg-surface px-4 py-2 text-body-sm font-medium text-foreground transition-colors duration-normal hover:bg-muted">
          {uploading ? "Uploading and checking image…" : watch("imageUrl") ? "Replace image" : "Choose image"}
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

      {readOnly ? null : (
        <Button type="submit" className="mt-2 w-fit" disabled={submitting || uploading}>
          {submitting ? "Saving…" : submitLabel}
        </Button>
      )}
    </form>
  );
}

/** Show what was checked without treating a detector score as a final verdict. */
export function ArtworkAiCheckResult({ result }: { result: { score?: number; metadataHit: boolean } }) {
  return (
    <p role="status" className="max-w-96 text-center text-caption text-muted-foreground">
      {result.metadataHit
        ? "AI check: the image contains an AI-generation marker. The artwork will be flagged for review when you save it."
        : result.score !== undefined
          ? `AI check complete: the detector estimates ${Math.round(result.score * 100)}% likelihood of AI generation. The result will be considered when you save the artwork.`
          : "AI check unavailable. The image was uploaded, but could not be checked by the detector. Try replacing the image to check it again."}
    </p>
  );
}

/**
 * A plain control is named by wrapping it in its label (the shared Field). A group of buttons (chips, dropdown) is not
 * wrapped, or a click on the label would press its first button: it is a labelled group instead.
 */
function Field({ label, error, children, group }: { label: string; error?: string; children: React.ReactNode; group?: boolean }) {
  const id = React.useId();
  if (!group) return <BaseField label={label} error={error}>{children}</BaseField>;
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
      <span id={id} className="text-label text-foreground">{label}</span>
      {children}
      {error ? (
        <p role="alert" className="text-caption text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
