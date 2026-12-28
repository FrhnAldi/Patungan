import { avatarTone, initials } from "@/lib/formatters";
import { cn } from "@/lib/utils";

const sizes = {
  xs: "size-6 rounded-[5px] text-[10px]",
  sm: "size-8 rounded-md text-[11px]",
  md: "size-10 rounded-lg text-[13px]",
  lg: "size-14 rounded-xl text-lg",
};

export function Avatar({
  id,
  name,
  size = "md",
  className,
}: {
  id: string;
  name: string;
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-medium tracking-tight",
        avatarTone(id),
        sizes[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function AvatarStack({
  people,
  max = 4,
  size = "sm",
}: {
  people: { id: string; name: string }[];
  max?: number;
  size?: keyof typeof sizes;
}) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <div className="flex -space-x-1.5" aria-label={people.map((p) => p.name).join(", ")}>
      {shown.map((p) => (
        <Avatar key={p.id} id={p.id} name={p.name} size={size} className="ring-2 ring-surface" />
      ))}
      {rest > 0 ? (
        <span
          className={cn(
            "inline-flex items-center justify-center bg-canvas font-medium text-muted ring-2 ring-surface",
            sizes[size],
          )}
        >
          +{rest}
        </span>
      ) : null}
    </div>
  );
}
