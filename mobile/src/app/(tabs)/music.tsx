import { Music } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Empty, IslandTile } from "@/components/ui";
import { Screen } from "@/components/Screen";
import { accents } from "@/theme";

export default function MusicTab() {
  const { t } = useTranslation();
  return (
    <Screen title={t("music.title")} scroll={false}>
      <Empty
        icon={
          <IslandTile>
            <Music size={30} color={accents.music} />
          </IslandTile>
        }
        title={t("music.title")}
        text={t("music.soon")}
      />
    </Screen>
  );
}
