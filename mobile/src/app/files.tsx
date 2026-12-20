/**
 * Files to and from the PC: opens when the PC sends one, and from other apps'
 * Share menu (+native-intent.ts).
 */
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { CircleAlert, CircleCheck, FileDown, FileUp, X } from "lucide-react-native";
import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform, Pressable, StyleSheet, View } from "react-native";
import { Screen } from "@/components/Screen";
import { Button, Row, RowIcon, Section, Separator } from "@/components/ui";
import { useFileDetail } from "@/files/FilesCard";
import { cancelFile, dismissFile, saveFile, sendFiles, sendPhotos, sendShared, shareFile, useFiles } from "@/files/files";
import { isForPhotos, isOver, type PhoneFile } from "@/files/queue";
import { useLink } from "@/link/LinkProvider";
import { accents, useColors } from "@/theme";

export default function Files() {
  const { t } = useTranslation();
  const c = useColors();
  const { pc, ready, status } = useLink();
  const { shared } = useLocalSearchParams<{ shared?: string }>();
  const files = useFiles();
  const incoming = files.filter((f) => !f.toPc).reverse();
  const outgoing = files.filter((f) => f.toPc).reverse();
  const busy = files.some((f) => !isOver(f));
  const unreadable = () => Alert.alert(t("files.unreadable"));

  // A new `shared` for each share, also while this is open.
  useEffect(() => {
    if (!shared || !ready || !pc) return;
    sendShared()
      .then((ok) => ok || Alert.alert(t("files.unreadable")))
      .catch(() => Alert.alert(t("files.unreadable")));
    // Once per share.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared, ready, !!pc]);

  const pick = (from: () => Promise<boolean | null>) => () => void from().then((ok) => ok === false && unreadable(), unreadable);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  if (ready && !pc) {
    return (
      <Screen>
        <Section footer={t("files.pairFirst")}>
          <Row title={t("pc.pair")} tone={c.brand} onPress={() => router.replace("/pair")} />
        </Section>
      </Screen>
    );
  }

  const notes = [status.state !== "connected" && t("files.offline"), Platform.OS === "ios" && t("files.keepOpen")].filter(Boolean).join(" ");
  return (
    <Screen>
      {incoming.length > 0 && (
        <Section title={t("files.fromPc", { name: pc?.name })}>
          {incoming.map((f, i) => (
            <Fragment key={f.id}>
              {i > 0 && <Separator />}
              <FileRow file={f} />
              {f.status === "done" && <Actions file={f} />}
            </Fragment>
          ))}
        </Section>
      )}
      {outgoing.length > 0 && (
        <Section title={t("files.toPc", { name: pc?.name })} footer={t("files.where")}>
          {outgoing.map((f, i) => (
            <Fragment key={f.id}>
              {i > 0 && <Separator />}
              <FileRow file={f} />
            </Fragment>
          ))}
        </Section>
      )}
      <Section title={t("deck.widgets.files")} footer={busy ? notes : undefined}>
        <Row title={t("files.photos")} tone={c.brand} onPress={pick(sendPhotos)} />
        <Separator />
        <Row title={t("files.files")} tone={c.brand} onPress={pick(sendFiles)} />
      </Section>
      <View style={s.close}>
        <Button title={t("files.close")} variant="plain" onPress={close} />
      </View>
    </Screen>
  );
}

function FileRow({ file: f }: { file: PhoneFile }) {
  const { t } = useTranslation();
  const c = useColors();
  const detail = useFileDetail();
  const over = isOver(f);
  const Icon = f.status === "failed" ? CircleAlert : f.status === "done" ? CircleCheck : f.toPc ? FileUp : FileDown;
  return (
    <View>
      <Row
        title={f.name}
        detail={detail(f)}
        leading={
          <RowIcon>
            <Icon size={20} color={f.status === "failed" ? (c.destructive as string) : f.status === "done" ? accents.go : (c.label as string)} />
          </RowIcon>
        }
        trailing={
          <Pressable
            onPress={() => {
              if (!over) return cancelFile(f.id);
              // The only copy on this phone, unless it was saved.
              if (f.toPc || f.status !== "done") return dismissFile(f.id);
              Alert.alert(t("files.removeTitle", { name: f.name }), t("files.removeText"), [
                { text: t("pc.cancel"), style: "cancel" },
                { text: t("files.remove"), style: "destructive", onPress: () => dismissFile(f.id) },
              ]);
            }}
            accessibilityRole="button"
            accessibilityLabel={t(over ? "files.dismiss" : "files.cancel", { name: f.name })}
            style={({ pressed }) => [s.x, pressed && s.pressed]}
          >
            <X size={20} color={c.secondaryLabel as string} />
          </Pressable>
        }
      />
      {f.status === "running" && (
        <View style={[s.bar, { backgroundColor: c.fill }]}>
          <View style={[s.barFill, { backgroundColor: c.brand, width: `${f.size ? (f.done / f.size) * 100 : 100}%` }]} />
        </View>
      )}
    </View>
  );
}

function Actions({ file: f }: { file: PhoneFile }) {
  const { t } = useTranslation();
  const c = useColors();
  const [saved, setSaved] = useState<"photos" | "files" | null>(null);
  const save = (where: "photos" | "files") => () =>
    void saveFile(f, where).then(
      (done) => {
        if (!done) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setSaved(where);
      },
      () => Alert.alert(t("files.saveFailed"), t(where === "photos" ? "files.saveFailedPhotos" : "files.saveFailedFiles")),
    );
  const files = Platform.OS === "ios" ? "files.saveToFiles" : "files.saveToDownloads";
  return (
    <>
      {isForPhotos(f.name) && (
        <>
          <Separator />
          <Row title={t(saved === "photos" ? "files.saved" : "files.saveToPhotos")} tone={c.brand} onPress={save("photos")} />
        </>
      )}
      <Separator />
      <Row title={t(saved === "files" ? "files.saved" : files)} tone={c.brand} onPress={save("files")} />
      <Separator />
      <Row title={t("files.share")} tone={c.brand} onPress={() => void shareFile(f).catch(() => {})} />
    </>
  );
}

const s = StyleSheet.create({
  x: { width: 44, height: 44, marginVertical: -8, marginRight: -12, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.5 },
  bar: { height: 4, borderRadius: 2, marginHorizontal: 16, marginBottom: 12, overflow: "hidden" },
  barFill: { height: 4, borderRadius: 2 },
  close: { margin: 16 },
});
