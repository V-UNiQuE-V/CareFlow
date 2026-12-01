import Link from "next/link";
import { ChevronLeft } from "lucide-react";

export default function CaseNotFound() {
  return (
    <div role="alert" className="mx-auto w-full max-w-[1100px] space-y-3 px-4 py-8 md:px-8">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden="true" />
        All discharges
      </Link>
      <h1 className="font-display text-[40px] leading-[1] md:text-[48px]">This case could not be found</h1>
      <p className="max-w-[60ch] text-[14px] text-muted-foreground">
        Check the case ID, or open the patient from today&rsquo;s discharges.
      </p>
    </div>
  );
}
