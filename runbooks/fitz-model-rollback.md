# Fitz gallery backup and rollback plan

Prepared 2026-10-17, before changing the original painting surfaces.

## Verified recovery baseline

- Workspace: `C:\Users\Me\Documents\DATN`
- Active model: `apps/web-gateway/public/pre-made-models/gallery-3-fitz-favourites.glb`
- Backup: `.runtime-logs/model-backups/gallery-3-fitz-favourites.20261017-201641-489.glb`
- Size: **8,327,776 bytes**
- SHA-256: `85719DB00F84FC10C04301FA91AF10AF58062A07541DA6997B97962A47FDCDD2`
- Original appearance: paintings, decorative frames, room, and furnishings remain visible.

The copy was verified against the active model when created. This runbook is tracked;
the backup remains a local ignored file. The original GLB is also unchanged in Git.
Copy the backup to separate storage if protection against disk loss is needed.

## Before implementing changes

1. Keep the verified backup immutable. Work on the active model or a new variant.
2. Prefer changing painting materials on a cloned scene only for group exhibitions.
   Preserve the original GLB and the curated exhibition appearance where possible.
3. Save a separate copy of every renderer/editor/viewer file that will change, and
   record its original path. The workspace already has uncommitted changes, so a
   Git reset or checkout is not a safe way to recover the current baseline.
4. Record every new variant asset, material mapping, and configuration flag added.
5. Capture matching camera views of rectangular and irregular paintings, their
   frames, and the room before editing. Check both editor and published viewer.

## When to roll back

Roll back if the model fails to load, frames or room surfaces disappear, original
paintings remain visible through the backing, contributions flicker or misalign,
curated exhibitions change unexpectedly, or performance becomes unacceptable.

## Restore the original GLB

Run these commands in PowerShell. Stop any model conversion/export process first.
This verifies the backup before overwriting the active asset and verifies the result.

```powershell
$workspacePath = 'C:\Users\Me\Documents\DATN'
$backupPath = Join-Path $workspacePath '.runtime-logs\model-backups\gallery-3-fitz-favourites.20261017-201641-489.glb'
$activeModelPath = Join-Path $workspacePath 'apps\web-gateway\public\pre-made-models\gallery-3-fitz-favourites.glb'
$expectedHash = '85719DB00F84FC10C04301FA91AF10AF58062A07541DA6997B97962A47FDCDD2'

if ((Get-FileHash -LiteralPath $backupPath -Algorithm SHA256 -ErrorAction Stop).Hash -ne $expectedHash) {
    throw 'Backup hash mismatch. Do not restore from this file.'
}

# Preserve the failed version for investigation before restoring.
if (Test-Path -LiteralPath $activeModelPath) {
    $failedModelPath = Join-Path $workspacePath ('.runtime-logs\model-backups\fitz-failed-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.glb')
    Copy-Item -LiteralPath $activeModelPath -Destination $failedModelPath -ErrorAction Stop
}

Copy-Item -LiteralPath $backupPath -Destination $activeModelPath -Force -ErrorAction Stop
if ((Get-FileHash -LiteralPath $activeModelPath -Algorithm SHA256).Hash -ne $expectedHash) {
    throw 'Restored model verification failed.'
}
'Original Fitz model restored and verified.'
```

## Revert rendering changes too

### Material replacement implementation (2026-10-17)

The GLB remains unchanged. Pre-change copies of the four edited rendering files
are under `.runtime-logs/model-backups/fitz-rendering-before-neutral-20261017/`,
with their original workspace-relative paths preserved:

- `apps/web-gateway/src/components/spatial/ExhibitionSceneRenderer.tsx`
- `apps/web-gateway/src/components/spatial/RoomEnvironment.tsx`
- `apps/web-gateway/src/components/spatial/exhibition/ExhibitionLiveScene.tsx`
- `apps/web-gateway/src/components/exhibition-editor/ExhibitionEditor.tsx`

To undo material replacement, copy those four files back to their corresponding
workspace paths. Review later edits before overwriting files. The added
`fitz-neutral-paintings.ts`, `fitz-neutral-paintings.test.ts`, and
`fitz-painting-mode.tsx` become unused after that restoration and may be removed.
No database migration or backend rollback is required for this material change.

Inspection contact sheets are in the same `model-backups` directory:
`fitz-material-inspection.png`, `fitz-extra-materials.png`, and `fitz-material64.png`.
Additional mixed-material inspections are `fitz-material41.png` and `fitz-material82.png`.
Headless Three.js render checks of two room views are saved as
`fitz-visual-check/neutral.png` and `fitz-visual-check/east.png`. These verify the
material replacement on the actual GLB; they are separate from the authenticated
application's editor/viewer UI.

Restoring the GLB alone does not undo code that hides meshes or replaces materials.

1. Disable the new painting-removal option, if one was introduced.
2. Restore only files or edits made for painting removal, using the pre-change copies.
   Preserve the existing group exhibition, custom gallery, and Add Content work.
3. If a separate cleaned GLB was introduced, point Fitz back to
   `gallery-3-fitz-favourites.glb`. Leave the variant unused until recovery is verified.
4. Check editor, preview, and published viewer paths; all must use the restored behavior.

Likely implementation points include `ExhibitionSceneRenderer.tsx`,
`ExhibitionEditorViewport.tsx`, `ExhibitionLiveScene.tsx`, and
`exhibition-room-options.ts`. Record the actual changed files before implementation;
this list is a guide, not a claim that those files have been backed up.

## Reload and verify

1. Fully reload the browser tab to discard the cached Three.js model and materials.
   If an old version persists, disable browser cache in developer tools and reload.
2. The current gateway runs on the host at `http://localhost:3000`; restart its dev
   process if code changes are not picked up. Backend container restarts are not
   needed for a frontend model/material rollback.
3. If using a built gateway container instead, rebuild and recreate that gateway
   with the Compose configuration used to launch it.
4. Confirm the Fitz room loads, original paintings and frames are visible, and
   furniture, lighting, and camera controls still work.
5. Open both curated and group exhibitions. Check Define Space, Add Content,
   Preview, and a published exhibition. Confirm no duplicate artwork layers or
   loading errors appear.
6. Run the gateway type check if rendering code was reverted. Check
   `http://localhost:3000/api/health` reports `status: "ok"`.

This rollback concerns model assets and rendering code. Do not delete exhibitions,
placements, database volumes, or Docker volumes to restore the gallery appearance.
