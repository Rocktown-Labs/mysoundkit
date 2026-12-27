/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
import { Image } from "expo-image";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { GestureResponderEvent, LayoutChangeEvent } from "react-native";

import type { CreationTheme } from "@/components/creation/creation-controls";
import { dragMerchPosition, merchPrintAreaSummary } from "@/lib/merch-protocol";
import type { MerchPosition, MerchPrintArea } from "@/lib/merch-protocol";

interface CanvasSize {
  readonly height: number;
  readonly width: number;
}

/**
 * Print-area preview at actual proportions. Dragging the artwork moves it in
 * print-area inches and clamping keeps it inside the printable bounds.
 */
export function MerchEditorCanvas({
  area,
  disabled = false,
  onChange,
  onDragChange,
  position,
  src,
  theme,
}: {
  readonly area: MerchPrintArea;
  readonly disabled?: boolean;
  readonly onChange: (position: MerchPosition) => void;
  readonly onDragChange?: (dragging: boolean) => void;
  readonly position: MerchPosition;
  readonly src: string;
  readonly theme: CreationTheme;
}) {
  const [canvas, setCanvas] = useState<CanvasSize>({ height: 0, width: 0 }),
    dragRef = useRef<{
      position: MerchPosition;
      x: number;
      y: number;
    } | null>(null),
    handleLayout = (event: LayoutChangeEvent) => {
      const { height, width } = event.nativeEvent.layout;
      setCanvas((current) =>
        current.height === height && current.width === width
          ? current
          : { height, width }
      );
    },
    handleGrant = (event: GestureResponderEvent) => {
      dragRef.current = {
        position,
        x: event.nativeEvent.pageX,
        y: event.nativeEvent.pageY,
      };
      onDragChange?.(true);
    },
    handleMove = (event: GestureResponderEvent) => {
      const origin = dragRef.current;
      if (!origin || disabled) {
        return;
      }
      onChange(
        dragMerchPosition(
          origin.position,
          area,
          {
            x: event.nativeEvent.pageX - origin.x,
            y: event.nativeEvent.pageY - origin.y,
          },
          canvas
        )
      );
    },
    clearDrag = () => {
      if (dragRef.current) {
        dragRef.current = null;
        onDragChange?.(false);
      }
    };

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.caption, { color: theme.mutedText }]}>
        {merchPrintAreaSummary(area)}
      </Text>
      <View
        accessibilityLabel="Print area"
        onLayout={handleLayout}
        style={[
          styles.printArea,
          {
            aspectRatio: area.width / area.height,
            backgroundColor: theme.muted,
            borderColor: theme.mutedText,
          },
        ]}
      >
        <View
          accessibilityLabel="Move artwork in the print area"
          accessibilityRole="adjustable"
          onMoveShouldSetResponder={() => !disabled}
          onResponderGrant={handleGrant}
          onResponderMove={handleMove}
          onResponderRelease={clearDrag}
          onResponderTerminate={clearDrag}
          onResponderTerminationRequest={() => disabled}
          onStartShouldSetResponder={() => !disabled}
          style={[
            styles.artworkBox,
            {
              borderColor: theme.primary,
              height: `${(position.height / area.height) * 100}%`,
              left: `${(position.left / area.width) * 100}%`,
              opacity: disabled ? 0.75 : 1,
              top: `${(position.top / area.height) * 100}%`,
              width: `${(position.width / area.width) * 100}%`,
            },
          ]}
        >
          <Image
            contentFit="fill"
            pointerEvents="none"
            source={{ uri: src }}
            style={styles.artworkImage}
          />
        </View>
      </View>
      <Text style={[styles.hint, { color: theme.mutedText }]}>
        This is the print area at its actual proportions. Drag your artwork to
        move it. Generated mockups show its placement on the finished product.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  artworkBox: {
    borderWidth: 2,
    overflow: "hidden",
    position: "absolute",
  },
  artworkImage: { height: "100%", width: "100%" },
  caption: {
    fontSize: 12.5,
    fontWeight: "600",
    textAlign: "center",
  },
  hint: {
    fontSize: 11.5,
    fontWeight: "500",
    lineHeight: 16,
    textAlign: "center",
  },
  printArea: {
    alignSelf: "center",
    borderStyle: "dashed",
    borderWidth: 1,
    maxWidth: 320,
    overflow: "hidden",
    width: "100%",
  },
  wrapper: { alignItems: "center", gap: 12, width: "100%" },
});
