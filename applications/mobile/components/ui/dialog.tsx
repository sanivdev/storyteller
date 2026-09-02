import * as DialogPrimitive from "@rn-primitives/dialog"
import { X } from "lucide-react-native"
import * as React from "react"
import {
  Platform,
  Text,
  View,
  type ViewProps,
  useWindowDimensions,
} from "react-native"
import { KeyboardAvoidingView } from "react-native-keyboard-controller"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Icon } from "@/components/ui/icon"
import { cn } from "@/lib/utils"

import { PortalContext } from "./portal-context"

const Dialog = DialogPrimitive.Root

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

/**
 * The overlay's breathing room. Kept as inline style rather than utility
 * classes because the safe-area insets have to be added to them, and an inline
 * `paddingLeft` silently wins over a `px-*` class.
 */
const overlayPaddingVertical = 8
const overlayPaddingHorizontal = 24

/**
 * The dialog used to be hoisted into react-native-screens' `FullWindowOverlay`,
 * which puts it in its own UIWindow. In this app that window never painted:
 * instrumentation showed the overlay mounted and correctly laid out (320x693,
 * the full screen) while nothing at all appeared on the device. It also sat
 * outside the app's `GestureHandlerRootView`, so the colour picker's panel
 * could not have received a touch there either.
 *
 * Every screen that opens a dialog already renders its own `PortalHost` (or
 * falls back to the root one in `app/_layout.tsx`), which is what keeps a
 * dialog above a native modal screen — the separate window was never what made
 * that work.
 */
function DialogOverlay({
  className,
  children,
  ...props
}: Omit<DialogPrimitive.OverlayProps, "asChild"> &
  React.RefAttributes<DialogPrimitive.OverlayRef> & {
    children?: React.ReactNode
  }) {
  const insets = useSafeAreaInsets()

  return (
    <DialogPrimitive.Overlay
      className={cn(
        "absolute top-0 right-0 bottom-0 left-0 z-50 flex items-center justify-center bg-black/50",
        Platform.select({
          web: "animate-in fade-in-0 fixed cursor-default [&>*]:cursor-auto",
        }),
        className,
      )}
      {...props}
      asChild={Platform.OS !== "web"}
    >
      <View style={{ flex: 1 }}>
        {/* A dialog with a text field (naming a custom font) is centred, so the
            keyboard covers it. The avoiding view carries its own bottom
            padding, hence the inner view holding ours. */}
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              paddingTop: insets.top + overlayPaddingVertical,
              paddingBottom: insets.bottom + overlayPaddingVertical,
              paddingLeft: insets.left + overlayPaddingHorizontal,
              paddingRight: insets.right + overlayPaddingHorizontal,
            }}
          >
            <>{children}</>
          </View>
        </KeyboardAvoidingView>
      </View>
    </DialogPrimitive.Overlay>
  )
}
function DialogContent({
  className,
  children,
  ...props
}: DialogPrimitive.ContentProps &
  React.RefAttributes<DialogPrimitive.ContentRef>) {
  const portalHostName = React.useContext(PortalContext)
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()

  // Bound the dialog to what is actually on screen. Without this a tall dialog
  // is centred and overflows symmetrically, sliding under the status bar — the
  // overlay's own safe-area padding cannot save it, because the content is
  // simply taller than the space it is being centred in.
  const maxHeight =
    height - insets.top - insets.bottom - overlayPaddingVertical * 2

  return (
    children && (
      <DialogPortal hostName={portalHostName}>
        <DialogOverlay>
          <DialogPrimitive.Content
            className={cn(
              "border-border bg-background z-50 mx-auto flex w-full max-w-full flex-col gap-4 rounded-lg border p-6 shadow-lg shadow-black/5 sm:max-w-lg",
              Platform.select({
                web: "animate-in fade-in-0 zoom-in-95 duration-200",
              }),
              className,
            )}
            style={{ maxHeight }}
            {...props}
          >
            <>{children}</>
            <DialogPrimitive.Close
              className={cn(
                "absolute top-4 right-4 rounded opacity-70 active:opacity-100",
                Platform.select({
                  web: "ring-offset-background focus:ring-ring data-[state=open]:bg-accent transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-none",
                }),
              )}
              hitSlop={12}
            >
              <Icon
                as={X}
                className={cn(
                  "text-accent-foreground web:pointer-events-none size-4 shrink-0",
                )}
              />
              <Text className="sr-only">Close</Text>
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogOverlay>
      </DialogPortal>
    )
  )
}

function DialogHeader({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  )
}

function DialogTitle({
  className,
  ...props
}: DialogPrimitive.TitleProps & React.RefAttributes<DialogPrimitive.TitleRef>) {
  return (
    <DialogPrimitive.Title
      className={cn(
        "text-foreground text-lg leading-none font-semibold",
        className,
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.DescriptionProps &
  React.RefAttributes<DialogPrimitive.DescriptionRef>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
