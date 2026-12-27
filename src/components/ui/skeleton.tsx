import { cn } from "@/lib/utils/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-lg", className)} aria-hidden />;
}

export function MediaCardSkeleton() {
  return (
    <div className="w-full">
      <Skeleton className="w-full aspect-[2/3] rounded-xl" />
      <Skeleton className="h-4 w-4/5 mt-3" />
      <Skeleton className="h-3 w-2/5 mt-2" />
    </div>
  );
}

export function CardRowSkeleton({ count = 7, wide = false }: { count?: number; wide?: boolean }) {
  return (
    <div className="space-y-4">
      <Skeleton className="h-6 w-44" />
      <div className={cn("grid gap-3 sm:gap-4", wide ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" : "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7")}>
        {Array.from({ length: count }).map((_, i) => <MediaCardSkeleton key={i} />)}
      </div>
    </div>
  );
}

export function HeroSkeleton() {
  return (
    <div className="relative h-[62vh] min-h-[460px] max-h-[740px] w-full bg-surface overflow-hidden">
      <Skeleton className="absolute inset-0 rounded-none" />
      <div className="relative container mx-auto px-4 sm:px-6 lg:px-10 h-full flex items-end pb-16">
        <div className="max-w-xl space-y-4">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-14 w-4/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <div className="flex gap-3 pt-2">
            <Skeleton className="h-12 w-32 rounded-xl" />
            <Skeleton className="h-12 w-32 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
