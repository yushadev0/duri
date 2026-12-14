import { Volume2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Empty, IslandTile } from "@/components/ui";
import { Screen } from "@/components/Screen";
import { accents } from "@/theme";

export default function SoundTab() {
  const { t } = useTranslation();
  return (
    <Screen title={t("sound.title")} scroll={false}>
      <Empty
        icon={
          <IslandTile>
            <Volume2 size={30} color={accents.clipboard} />
          </IslandTile>
        }
        title={t("sound.title")}
        text={t("sound.soon")}
      />
    </Screen>
  );
}
