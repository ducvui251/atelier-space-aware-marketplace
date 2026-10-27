import { Badge } from "@/components/ui/badge";
import { NEW_ADDRESS, describeAddress, type SavedAddress } from "@/lib/address-book";
import { cn } from "@/lib/utils";

/**
 * Checkout's "where to" choice: the customer's saved addresses as radio options (the default preselected) and, last, the
 * option to type a new one. With nothing saved it renders nothing and the plain address form stands alone.
 */
export function AddressPickerView({ addresses, selected, onSelect }: { addresses: SavedAddress[]; selected: string; onSelect: (value: string) => void }) {
  if (addresses.length === 0) return null;
  const option = (value: string, children: React.ReactNode) => (
    <label key={value} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors", selected === value ? "border-primary bg-primary/5" : "border-border bg-surface hover:bg-muted/40")}>
      <input type="radio" name="saved-address" value={value} checked={selected === value} onChange={() => onSelect(value)} className="mt-1 size-4" />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="eyebrow mb-1">Deliver to</legend>
      {addresses.map((address) =>
        option(
          address.id,
          <>
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-body-sm font-medium text-foreground">{address.label || address.fullName}</span>
              {address.isDefault ? <Badge variant="success">Default</Badge> : null}
            </span>
            <span className="block text-body-sm text-foreground">{address.fullName} · {address.phone}</span>
            <span className="block text-caption text-muted-foreground">{describeAddress(address)}</span>
          </>,
        ),
      )}
      {option(NEW_ADDRESS, <span className="text-body-sm font-medium text-foreground">Use a new address</span>)}
    </fieldset>
  );
}

/** The picker with its state owned by the checkout page. */
export const AddressPicker = AddressPickerView;
