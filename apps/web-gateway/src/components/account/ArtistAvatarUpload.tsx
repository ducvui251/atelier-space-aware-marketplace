"use client";

import * as React from "react";
import Image from "next/image";
import { IMAGE_UPLOAD_ALLOWED_MIME_TYPES, IMAGE_UPLOAD_MAX_BYTES } from "@atelier/contracts";
import { Button } from "@/components/ui/button";
import { displayableImageUrl } from "@/lib/image-hosts";
import {
  ARTIST_AVATAR_UPLOAD_PATH,
  ARTIST_PROFILE_UPDATE_PATH,
  responseErrorMessage,
  responseImageUrl,
  validateArtistAvatarFile,
} from "./artist-avatar-upload";

interface ArtistAvatarUploadProps {
  currentImageUrl?: string;
  onUploaded?: (imageUrl: string) => void;
}

export function ArtistAvatarUpload({ currentImageUrl = "", onUploaded }: ArtistAvatarUploadProps) {
  const [previewUrl, setPreviewUrl] = React.useState(currentImageUrl);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const inputId = `artist-avatar-file-${React.useId().replace(/:/g, "")}`;
  const objectPreviewUrl = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!objectPreviewUrl.current) setPreviewUrl(currentImageUrl);
  }, [currentImageUrl]);

  React.useEffect(
    () => () => {
      if (objectPreviewUrl.current) URL.revokeObjectURL(objectPreviewUrl.current);
    },
    [],
  );

  function clearObjectPreview() {
    if (objectPreviewUrl.current) {
      URL.revokeObjectURL(objectPreviewUrl.current);
      objectPreviewUrl.current = null;
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    setUploadError(null);
    setSavedMessage(null);
    const validationError = validateArtistAvatarFile(
      file,
      IMAGE_UPLOAD_ALLOWED_MIME_TYPES,
      IMAGE_UPLOAD_MAX_BYTES,
    );
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    clearObjectPreview();
    const localPreviewUrl = URL.createObjectURL(file);
    objectPreviewUrl.current = localPreviewUrl;
    setPreviewUrl(localPreviewUrl);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploadResponse = await fetch(ARTIST_AVATAR_UPLOAD_PATH, {
        method: "POST",
        body: formData,
      });
      const uploadBody = await uploadResponse.json().catch(() => null);
      if (!uploadResponse.ok) {
        setUploadError(responseErrorMessage(uploadBody, "Image upload failed"));
        return;
      }

      const uploadedImageUrl = responseImageUrl(uploadBody);
      if (!uploadedImageUrl) {
        setUploadError("Image upload succeeded but returned no image URL.");
        return;
      }

      const profileResponse = await fetch(ARTIST_PROFILE_UPDATE_PATH, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ imageUrl: uploadedImageUrl }),
      });
      const profileBody = await profileResponse.json().catch(() => null);
      if (!profileResponse.ok) {
        if (profileResponse.status === 404 || profileResponse.status === 405) {
          setUploadError(
            `Avatar uploaded, but ${ARTIST_PROFILE_UPDATE_PATH} is not available yet.`,
          );
        } else {
          setUploadError(
            responseErrorMessage(profileBody, "Avatar upload succeeded, but profile update failed."),
          );
        }
        return;
      }

      const savedImageUrl = responseImageUrl(profileBody) ?? uploadedImageUrl;
      clearObjectPreview();
      setPreviewUrl(savedImageUrl);
      setSavedMessage("Artist avatar updated.");
      onUploaded?.(savedImageUrl);
    } catch {
      setUploadError("Avatar upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  const imageSource = previewUrl.startsWith("blob:") ? previewUrl : displayableImageUrl(previewUrl);
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  return (
    // the frame as it was before: one big round picture centred in the right column, the button under it
    <section aria-labelledby={`${inputId}-title`} className="order-first flex flex-col items-center gap-4 lg:order-none lg:h-full lg:justify-center">
      <h2 id={`${inputId}-title`} className="sr-only">
        Artist avatar
      </h2>

      <div className="flex flex-col items-center gap-4">
        <div className="relative size-56 shrink-0 overflow-hidden rounded-full border border-border bg-muted shadow-sm sm:size-72 lg:size-96">
          {imageSource ? (
            <Image
              src={imageSource}
              alt="Artist avatar preview"
              fill
              sizes="(max-width: 640px) 224px, (max-width: 1024px) 288px, 384px"
              className="object-cover"
              unoptimized
            />
          ) : (
            <span className="flex size-full items-center justify-center px-3 text-center text-caption text-muted-foreground">
              No avatar
            </span>
          )}
        </div>

        <div className="flex flex-col items-center gap-2">
          <Button asChild type="button" variant="outline" size="sm" disabled={uploading}>
            <label htmlFor={inputId} className="cursor-pointer">
              {uploading ? "Uploading…" : "Choose image"}
              <input
                id={inputId}
                type="file"
                accept={IMAGE_UPLOAD_ALLOWED_MIME_TYPES.join(",")}
                className="sr-only"
                aria-describedby={uploadError ? `${hintId} ${errorId}` : hintId}
                disabled={uploading}
                onChange={handleFileChange}
              />
            </label>
          </Button>
          <p id={hintId} className="text-caption text-muted-foreground">
            JPG, PNG, WEBP, or AVIF. Maximum 5 MB.
          </p>
          {uploading ? (
            <p className="text-caption text-muted-foreground" role="status">
              Uploading and saving avatar…
            </p>
          ) : null}
        </div>
      </div>

      {uploadError ? (
        <p id={errorId} role="alert" className="rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground">
          {uploadError}
        </p>
      ) : null}
      {savedMessage ? (
        <p role="status" className="rounded-md border border-success bg-success-soft px-3 py-2 text-body-sm text-success-foreground">
          {savedMessage}
        </p>
      ) : null}
    </section>
  );
}
