import {
  definePluginApp,
  experimental_lazy,
  useBbNavigate,
  useSettings,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ExternalLinkIcon } from "./ui/icons.js";

// Load the dashboard UI lazily so BB startup pays near-zero cost when closed.
const LazyBeszelDashboard = experimental_lazy(() =>
  import("./ui/BeszelDashboard.js").then((module) => ({
    default: module.BeszelDashboard,
  })),
);

function BeszelHeaderActions() {
  const { values } = useSettings();
  const navigate = useBbNavigate();

  const rawPublicUrl =
    typeof values?.publicUrl === "string" ? values.publicUrl.trim() : "";
  const safePublicUrl =
    rawPublicUrl.startsWith("https://") || rawPublicUrl.startsWith("http://")
      ? rawPublicUrl
      : null;

  return (
    <div className="flex items-center gap-1.5">
      {safePublicUrl !== null ? (
        <Button
          variant="outline"
          size="sm"
          className="h-7 gap-1.5 px-2.5 text-xs"
          onClick={() => {
            navigate.openUrl(safePublicUrl);
          }}
        >
          <span>Open Beszel</span>
          <ExternalLinkIcon className="size-3.5" />
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-foreground"
        aria-label="Beszel plugin settings"
        onClick={() => navigate.experimental_toSettings()}
      >
        <Icon name="Settings" className="size-3.5" />
      </Button>
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.navPanel({
    id: "monitoring",
    title: "Beszel",
    icon: "Activity",
    path: "monitoring",
    component: LazyBeszelDashboard,
    headerContent: BeszelHeaderActions,
  });
});
