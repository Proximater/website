// App Store and Google Play badges (hero, pricing card and footer).
//
// Which version of each badge the page shows is chosen by the imports below:
//   ./StoreBadgesLive    - the app is in that store: the badge links to the listing
//   ./StoreBadgesNotLive - the app is out of that store: the same badge, no link
// The App Store has the app. Google Play doesn't yet: the new developer account has no
// listing, so the Play link would 404. Switch GooglePlayBadge once the listing is public.
import { AppStoreBadge } from "./StoreBadgesLive";
import { GooglePlayBadge } from "./StoreBadgesNotLive";

export type BadgeProps = { imgClass?: string; trailingSpace?: boolean };

/** Badges side by side (hero). The spacing reproduces the old markup's " &nbsp; &nbsp; ",
 *  whose first space fell inside the App Store link. */
export function StoreBadgesInline() {
  return (
    <div>
      <AppStoreBadge trailingSpace />
      {"    "}
      <GooglePlayBadge />
    </div>
  );
}

/** Badges stacked (pricing card and footer). */
export function StoreBadgesStacked({ className }: { className: string }) {
  return (
    <div className={className}>
      <AppStoreBadge imgClass="appstore-original" />
      <br />
      <br />
      <GooglePlayBadge imgClass="googleplay-original" />
    </div>
  );
}
