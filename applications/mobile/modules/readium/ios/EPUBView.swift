import ExpoModulesCore
import Foundation
import WebKit
import ReadiumShared
import ReadiumNavigator
import ReadiumAdapterGCDWebServer

typealias Color = ReadiumNavigator.Color
typealias TextAlignment = ReadiumNavigator.TextAlignment

struct Highlight: Equatable {
    var id: String
    var color: UIColor
    var locator: Locator
}

struct CustomFont: Equatable {
    var uri: String
    var name: String
    var type: String
}

struct Props {
    var bookId: String?
    var locator: Locator?
    var isPlaying: Bool?
    var highlights: [Highlight]?
    var readaloudColor: Color?
    var readaloudDecoratorStyle: String?
    var customFonts: [CustomFont]?
    var foreground: Color?
    var background: Color?
    var fontFamily: FontFamily?
    var lineHeight: Double?
    var paragraphSpacing: Double?
    var narrationRecenterDelay: Double?
    var fontSize: Double?
    var textAlign: TextAlignment?
    var hyphenation: Bool?
    var paragraphIndent: Double?
    var pageInsetLeft: Int?
    var pageInsetRight: Int?
    var toolbarInset: Int?
    var pageInsetBottom: Int?
    var scrollMode: Bool?
}

struct FinalizedProps {
    var bookId: String
    var locator: Locator?
    var isPlaying: Bool
    var highlights: [Highlight]
    var readaloudColor: Color
    var readaloudDecoratorStyle: String
    var customFonts: [CustomFont]
    var foreground: Color
    var background: Color
    var fontFamily: FontFamily
    var lineHeight: Double
    var paragraphSpacing: Double
    var narrationRecenterDelay: Double
    var fontSize: Double
    var textAlign: TextAlignment
    var hyphenation: Bool
    var paragraphIndent: Double
    var pageInsetLeft: Int
    var pageInsetRight: Int
    var toolbarInset: Int
    var pageInsetBottom: Int
    var scrollMode: Bool
}

enum ReaderNavigationVerdict {
    /// The chapter the reader picked: it moves the page, cooldown or not.
    case allow
    /// Something else, while their request is still outstanding: it waits.
    case block
    /// No request outstanding; the usual rules apply.
    case none
}

/// How a fragment should be brought on screen.
enum ScrollPlacementMode: String {
    /// Keeping up with the narration: the page holds still until the fragment
    /// falls past the trigger height, then lands it below the toolbar.
    case follow
    /// A deliberate arrival: always bring the fragment to the anchor.
    case place
}

private struct EPUBLayoutChange {
    let finalProps: FinalizedProps
    let layoutModeChanged: Bool
    let enteredPageLayout: Bool
    let locatorChangedFromExternalUpdate: Bool
    let playbackStarted: Bool
}

private protocol EPUBLayoutBehavior {
    var supportsPagedClipScheduling: Bool { get }

    func preferences(for view: EPUBView) -> EPUBPreferences
    func submitModePreferences(on view: EPUBView, change: EPUBLayoutChange)
    func shouldNavigateToLocator(on view: EPUBView, change: EPUBLayoutChange) -> Bool
    func navigate(to locator: Locator, on view: EPUBView)
    func handleExternalLocatorChange(
        on view: EPUBView,
        change: EPUBLayoutChange,
        didNavigateToLocator: Bool
    )
    func handlePlayingFragmentChanged(
        on view: EPUBView,
        change: EPUBLayoutChange,
        newFragment: String?,
        oldFragment: String?
    )
    func keepPlayingLocatorVisible(
        on view: EPUBView,
        change: EPUBLayoutChange,
        didNavigateToLocator: Bool
    )
    func submitReadingPreferences(on view: EPUBView, change: EPUBLayoutChange)
    func isProgressionVisible(
        on view: EPUBView,
        currentLocator: Locator,
        progression: Double
    ) async -> Bool?
    /// A tap in one of the side zones. Returns true if it took the reader
    /// somewhere; false means the zone has no navigation meaning at this spot,
    /// and the tap belongs to whatever else wants it - here, the bottom bar.
    func handleEdgeTap(on view: EPUBView, forward: Bool) async -> Bool
}

private struct PagedEPUBLayoutBehavior: EPUBLayoutBehavior {
    let supportsPagedClipScheduling = true

    func preferences(for view: EPUBView) -> EPUBPreferences {
        view.preferences(for: view.props!)
    }

    func submitModePreferences(on view: EPUBView, change: EPUBLayoutChange) {
        if change.enteredPageLayout {
            view.navigator!.submitPreferences(view.preferences(for: change.finalProps, scroll: false))
        }
    }

    func shouldNavigateToLocator(on view: EPUBView, change: EPUBLayoutChange) -> Bool {
        guard let locator = change.finalProps.locator else {
            return false
        }

        return !change.enteredPageLayout && locator != view.navigator?.currentLocation
    }

    func navigate(to locator: Locator, on view: EPUBView) {
        view.go(locator: locator)
    }

    func handleExternalLocatorChange(
        on view: EPUBView,
        change: EPUBLayoutChange,
        didNavigateToLocator: Bool
    ) {}

    func handlePlayingFragmentChanged(
        on view: EPUBView,
        change: EPUBLayoutChange,
        newFragment: String?,
        oldFragment: String?
    ) {
        guard let fragmentId = newFragment, fragmentId != oldFragment || change.enteredPageLayout || change.playbackStarted else {
            return
        }

        view.schedulePagedClipChanged(fragmentId: fragmentId)
    }

    func keepPlayingLocatorVisible(
        on view: EPUBView,
        change: EPUBLayoutChange,
        didNavigateToLocator: Bool
    ) {}

    func submitReadingPreferences(on view: EPUBView, change: EPUBLayoutChange) {
        view.navigator!.submitPreferences(view.preferences(for: change.finalProps))
    }

    func isProgressionVisible(
        on view: EPUBView,
        currentLocator: Locator,
        progression: Double
    ) async -> Bool? {
        await view.isPagedProgressionVisible(currentLocator: currentLocator, progression: progression)
    }

    func handleEdgeTap(on view: EPUBView, forward: Bool) async -> Bool {
        await view.goFromEdgeTap(forward: forward)
    }
}

private struct ScrollEPUBLayoutBehavior: EPUBLayoutBehavior {
    let supportsPagedClipScheduling = false

    func preferences(for view: EPUBView) -> EPUBPreferences {
        view.preferences(for: view.props!, scroll: true)
    }

    func submitModePreferences(on view: EPUBView, change: EPUBLayoutChange) {
        view.navigator!.submitPreferences(view.preferences(for: change.finalProps, scroll: true))
    }

    func shouldNavigateToLocator(on view: EPUBView, change: EPUBLayoutChange) -> Bool {
        guard let locator = change.finalProps.locator else {
            return false
        }

        let currentLocation = view.navigator?.currentLocation
        if change.layoutModeChanged || currentLocation == nil {
            return true
        }

        // Every prop change runs this again - pausing, a typography tweak, the
        // toolbar being measured. The saved position lags behind the page
        // whenever the reader walks off on their own, since their scrolling
        // isn't saved while the narration plays; acting on a locator that
        // hasn't moved then drags them back to wherever the audio is. Only a
        // locator that actually changed asks for the page to move.
        guard change.locatorChangedFromExternalUpdate else {
            return false
        }

        switch view.readerNavigationVerdict(for: locator) {
        case .allow:
            break
        case .block:
            return false
        case .none:
            // Crossing into another chapter is the one recentering that moves
            // the page without asking the script, so the cooldown has to be
            // checked here too. Without it, a reader who has read on ahead of
            // the narration is thrown back to the audio at the very next
            // sentence - the cooldown held inside a chapter and nowhere else.
            if change.finalProps.isPlaying, view.isUserScrolling || view.hasPendingPlayRequest {
                return false
            }
        }

        return locator.href != currentLocation?.href
    }

    func navigate(to locator: Locator, on view: EPUBView) {
        view.go(locator: locator, scrollAfterNavigation: true)
    }

    func handleExternalLocatorChange(
        on view: EPUBView,
        change: EPUBLayoutChange,
        didNavigateToLocator: Bool
    ) {
        guard !didNavigateToLocator,
              change.locatorChangedFromExternalUpdate,
              !change.finalProps.isPlaying,
              let locator = change.finalProps.locator else {
            return
        }

        // Within the current resource, go() would top-align the fragment before we
        // scroll it back to its anchor, which reads as a jerky round trip. Scrolling
        // straight to the anchor keeps the movement in one direction.
        if let currentHref = view.navigator?.currentLocation?.href,
           locator.href == currentHref,
           locator.locations.fragments.first != nil {
            Task {
                await view.scrollFragmentIntoView(locator: locator)
            }
            return
        }

        view.go(locator: locator, scrollAfterNavigation: true)
    }

    func handlePlayingFragmentChanged(
        on view: EPUBView,
        change: EPUBLayoutChange,
        newFragment: String?,
        oldFragment: String?
    ) {}

    func keepPlayingLocatorVisible(
        on view: EPUBView,
        change: EPUBLayoutChange,
        didNavigateToLocator: Bool
    ) {
        guard !didNavigateToLocator,
              change.finalProps.isPlaying,
              // A standing "play from here" offer holds the page still: the
              // reader is looking at the sentence they tapped, and the audio
              // walking on must not drag them off it.
              !view.hasPendingPlayRequest,
              let locator = change.finalProps.locator else {
            return
        }

        Task {
            await view.scrollFragmentIntoView(locator: locator, respectUserScroll: true)
        }
    }

    func submitReadingPreferences(on view: EPUBView, change: EPUBLayoutChange) {}

    func isProgressionVisible(
        on view: EPUBView,
        currentLocator: Locator,
        progression: Double
    ) async -> Bool? {
        await view.isScrollProgressionVisible(progression: progression)
    }

    /// The side zones used to scroll a screenful - a leftover from when this
    /// reader paginated. Scrolling is the finger's job now, so the zones only
    /// mean something where the chapter runs out and there is nothing left to
    /// scroll to. Everywhere else the tap is an ordinary one.
    func handleEdgeTap(on view: EPUBView, forward: Bool) async -> Bool {
        guard await view.isAtScrollBoundary(end: forward) else { return false }

        return await view.goFromEdgeTap(forward: forward)
    }
}

class EPUBView: ExpoView {
    static weak var current: EPUBView?

    /// The blue a search result is painted in, the way Books marks one: opaque,
    /// and drawn *behind* the text so the words keep their own colour. The
    /// default highlight template paints over the text at 30% instead, which
    /// can't reach this tone whatever tint it is given.
    static let searchResultStyleId: Decoration.Style.Id = "storytellerSearchResult"
    static let searchResultTint = UIColor(red: 156 / 255, green: 195 / 255, blue: 213 / 255, alpha: 1)
    private static let searchResultDecorationId = "storyteller-search-result"
    private static let searchResultGroup = "search"

    /// "Play from here".
    ///
    /// A single tap on a narrated sentence proposes rather than acts: the
    /// sentence is marked in a paler version of the narration colour, and a
    /// floating button offers to start the audio there. While that offer
    /// stands the narration stops moving the page - the reader is looking at
    /// something, and dragging them back to the audio would answer a question
    /// they haven't answered yet.
    private static let pendingPlayDecorationId = "storyteller-pending-play"
    private static let pendingPlayGroup = "pendingPlay"
    private var pendingPlayFragment: String?

    /// Kept so the mark can be painted again - the reader can change the
    /// narration colour in the settings while the offer is still standing.
    private var pendingPlayLocator: Locator?

    /// The pale mark takes the reader's narration *hue* and nothing else: how
    /// faint it is is not their choice.
    ///
    /// This used to mix the narration colour halfway into the page, which
    /// keeps the hue but carries the colour's own saturation and lightness
    /// along with it - a deep blue would come out as a solid band where yellow
    /// gives a veil. These two numbers are what the default yellow measures
    /// under that old recipe (`#FFFF00` half-way into a white page is
    /// `#FFFF80`), so nothing changes for a reader who hasn't touched the
    /// setting.
    private static let pendingPlaySaturation: CGFloat = 0.5
    private static let pendingPlayBrightness: CGFloat = 1

    /// How far a colour with no hue to keep is mixed into the page instead.
    private static let pendingPlayFade: CGFloat = 0.5

    var hasPendingPlayRequest: Bool { pendingPlayFragment != nil }

    /// The sentence the focus mark sits on: where the audio is, or where it
    /// would resume from.
    ///
    /// Kept apart from the `locator` prop on purpose. Outside narration that
    /// prop is rewritten from the topmost visible element every time the
    /// reader scrolls, and a mark following it would hop from paragraph to
    /// paragraph down the page. This only moves when something actually asks
    /// it to.
    private var focusLocator: Locator?

    private let templates: [Decoration.Style.Id: HTMLDecorationTemplate] = {
        var templates = HTMLDecorationTemplate.defaultTemplates()
        templates[EPUBView.searchResultStyleId] = .highlight(
            defaultTint: EPUBView.searchResultTint,
            padding: UIEdgeInsets(top: 0, left: 1, bottom: 0, right: 1),
            lineWeight: 2,
            cornerRadius: 3,
            alpha: 1,
            experimentalPositioning: true
        )
        return templates
    }()
    let onLocatorChange = EventDispatcher()
    let onMiddleTouch = EventDispatcher()
    let onDoubleTouch = EventDispatcher()
    let onSentenceTap = EventDispatcher()
    let onSelection = EventDispatcher()
    let onError = EventDispatcher()
    let onHighlightTap = EventDispatcher()
    let onShowFootnote = EventDispatcher()
    let onScroll = EventDispatcher()
    /// Where the chapter has got to, for the scroll bar on the right edge.
    /// Fires for the narration's own scrolling as well as the reader's, with
    /// `user` telling them apart - the bar has to keep its thumb honest even
    /// while it is hidden.
    let onScrollProgress = EventDispatcher()
    let onDebug = EventDispatcher()

    public var navigator: EPUBNavigatorViewController?

    public var pendingProps: Props = Props()
    public var props: FinalizedProps?


    private var changingResource = false

    /// When the reader last moved the page themselves.
    ///
    /// The cooldown that stops the narration from fighting a reader who is
    /// scrolling used to live only in the injected script - so it died with the
    /// document. Reading on into another chapter handed the narration a brand
    /// new page with `lastUserScrollAt = 0`, and the very next sentence dragged
    /// the reader back to the audio. The view outlives every web view, so the
    /// timestamp belongs here, and the script syncs itself from it.
    private var lastUserScrollAt: Date = .distantPast

    /// Used until the reader's setting arrives, and whenever it can't be read.
    static let defaultUserScrollCooldown: TimeInterval = 8

    /// The reader's own delay, from the general settings.
    var userScrollCooldown: TimeInterval {
        props?.narrationRecenterDelay ?? EPUBView.defaultUserScrollCooldown
    }

    /// Taps arriving while we move the page for the reader aren't the reader
    /// asking for anything. A forced chapter change happens under their finger:
    /// the touch it interrupts must not come back as a tap on the text and
    /// bring the hidden player back with it.
    private var suppressTapsUntil: Date = .distantPast

    var isUserScrolling: Bool {
        Date().timeIntervalSince(lastUserScrollAt) < userScrollCooldown
    }

    var tapsAreSuppressed: Bool {
        Date() < suppressTapsUntil
    }

    /// How long ago the reader last scrolled, in milliseconds, for the script to
    /// line its own clock up with ours. Capped so a reader who never scrolled
    /// doesn't hand the script a nonsense number.
    var userScrollElapsedMilliseconds: Int {
        let elapsed = Date().timeIntervalSince(lastUserScrollAt)
        return Int(min(elapsed, userScrollCooldown * 2) * 1000)
    }

    func noteUserScroll() {
        lastUserScrollAt = Date()
    }

    private var foregroundObserver: NSObjectProtocol?

    /// Leaving the app is the reader taking their eyes off the page, so coming
    /// back starts the cooldown over.
    ///
    /// The audio walks on while they're away. Without this, the first sentence
    /// after their return dragged the page to wherever the narration had got
    /// to, the moment they looked at it. Now the page holds exactly where they
    /// left it, and the narration takes it back once their own delay has run -
    /// the same delay, and the same landing, as after a scroll of their own.
    /// The clock only ever runs while they're looking: it is set on the way
    /// back in, never on the way out.
    func registerForegroundObserver() {
        guard foregroundObserver == nil else { return }

        foregroundObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.lastUserScrollAt = Date()
        }
    }

    deinit {
        if let foregroundObserver {
            NotificationCenter.default.removeObserver(foregroundObserver)
        }
    }

    /// The chapter the reader asked to be taken to from a sheet, and how long
    /// we'll wait for it. The request is named by its href because the
    /// narration keeps sending locators of its own the whole time: whichever
    /// arrives first, only the chapter they picked may move the page.
    private var readerNavigationRequest: (href: String, until: Date)?

    func noteReaderNavigationRequest(href: String) {
        readerNavigationRequest = (href, Date().addingTimeInterval(3))
        // Their own scrolling must not turn their own request away.
        lastUserScrollAt = .distantPast
    }

    /// Whether this locator is the one the reader asked for, one the narration
    /// is trying to slip in ahead of it, or neither.
    ///
    /// Taking the request also starts the cooldown: the chapter they chose is
    /// theirs for as long as a chapter they'd scrolled to would be. Without
    /// that, the very next sentence took them straight back.
    func readerNavigationVerdict(for locator: Locator) -> ReaderNavigationVerdict {
        guard let request = readerNavigationRequest else { return .none }

        guard Date() < request.until else {
            readerNavigationRequest = nil
            return .none
        }

        guard EPUBView.hrefsMatch(locator.href.string, request.href) else {
            return .block
        }

        readerNavigationRequest = nil
        lastUserScrollAt = Date()
        return .allow
    }

    /// The href travels to the database and back before it returns as a prop,
    /// so compare it forgivingly: a differing prefix is still the same chapter.
    private static func hrefsMatch(_ lhs: String, _ rhs: String) -> Bool {
        lhs == rhs || lhs.hasSuffix(rhs) || rhs.hasSuffix(lhs)
    }

    /// A double tap is the reader asking to be taken somewhere: it ends the
    /// cooldown rather than waiting it out.
    func clearUserScroll() {
        lastUserScrollAt = .distantPast
    }

    private var lastEmittedLocator: Locator?
    private let pagedLayoutBehavior = PagedEPUBLayoutBehavior()
    private let scrollLayoutBehavior = ScrollEPUBLayoutBehavior()
    private var initialLocatorEmissionInProgress = false

    private func javascriptStringLiteral(_ value: String) -> String {
        guard let data = try? JSONEncoder().encode(value),
              let string = String(data: data, encoding: .utf8) else {
            return "\"\""
        }

        return string
    }

    private func javascriptStringArrayLiteral(_ values: [String]) -> String {
        guard let data = try? JSONEncoder().encode(values),
              let string = String(data: data, encoding: .utf8) else {
            return "[]"
        }

        return string
    }

    private func isSameLocatorPosition(_ lhs: Locator?, _ rhs: Locator?) -> Bool {
        guard let lhs, let rhs else {
            return lhs == nil && rhs == nil
        }

        guard lhs.href.isEquivalentTo(rhs.href) else {
            return false
        }

        let lhsFragment = lhs.locations.fragments.first
        let rhsFragment = rhs.locations.fragments.first
        if lhsFragment != nil || rhsFragment != nil {
            return lhsFragment == rhsFragment
        }

        switch (lhs.locations.progression, rhs.locations.progression) {
        case let (lhsProgression?, rhsProgression?):
            return abs(lhsProgression - rhsProgression) < 0.00001
        case (nil, nil):
            return true
        default:
            return false
        }
    }

    private func emitLocatorChange(_ locator: Locator) {
        lastEmittedLocator = locator
        onLocatorChange(locator.json)
    }

    private func shouldGateInitialLocatorEmission(for locator: Locator?) -> Bool {
        guard let locator else {
            return false
        }

        return locator.locations.fragments.first != nil || locator.locations.progression != nil
    }

    private func emitInitialCurrentLocatorIfReady() async {
        guard initialLocatorEmissionInProgress else {
            return
        }

        await emitCurrentLocator(suppressIfPropLocatorVisible: true)
        initialLocatorEmissionInProgress = false
    }

    private func layoutBehavior(for props: FinalizedProps? = nil) -> any EPUBLayoutBehavior {
        if (props ?? self.props)?.scrollMode == true {
            return scrollLayoutBehavior
        }

        return pagedLayoutBehavior
    }

    func layoutPreferences() -> EPUBPreferences {
        layoutBehavior(for: props!).preferences(for: self)
    }

    fileprivate func preferences(for props: FinalizedProps, scroll: Bool? = nil) -> EPUBPreferences {
        if let scroll {
            return EPUBPreferences(
                backgroundColor: props.background,
                fontFamily: props.fontFamily,
                fontSize: props.fontSize,
                lineHeight: props.lineHeight,
                paragraphSpacing: props.paragraphSpacing,
                scroll: scroll,
                textAlign: props.textAlign,
                textColor: props.foreground
            )
        }

        return EPUBPreferences(
            backgroundColor: props.background,
            fontFamily: props.fontFamily,
            fontSize: props.fontSize,
            lineHeight: props.lineHeight,
            paragraphSpacing: props.paragraphSpacing,
            textAlign: props.textAlign,
            textColor: props.foreground
        )
    }

    public func finalizeProps() {
        let oldProps = props

        let finalProps = FinalizedProps(
            bookId: pendingProps.bookId!,
            locator: pendingProps.locator,
            isPlaying: pendingProps.isPlaying ?? oldProps?.isPlaying ?? false,
            highlights: pendingProps.highlights ?? oldProps?.highlights ?? [],
            readaloudColor: pendingProps.readaloudColor ?? oldProps?.readaloudColor ?? Color(color: .yellow)!,
            readaloudDecoratorStyle: pendingProps.readaloudDecoratorStyle ?? oldProps?.readaloudDecoratorStyle ?? "highlight",
            customFonts: pendingProps.customFonts ?? oldProps?.customFonts ?? [],
            foreground: pendingProps.foreground ?? oldProps?.foreground ?? Color(hex: "#111111")!,
            background: pendingProps.background ?? oldProps?.background ?? Color(hex: "#FFFFFF")!,
            fontFamily: pendingProps.fontFamily ?? oldProps?.fontFamily ?? FontFamily(rawValue: "Literata"),
            lineHeight: pendingProps.lineHeight ?? oldProps?.lineHeight ?? 1.4,
            paragraphSpacing: pendingProps.paragraphSpacing ?? oldProps?.paragraphSpacing ?? 0.5,
            narrationRecenterDelay: pendingProps.narrationRecenterDelay ?? oldProps?.narrationRecenterDelay ?? EPUBView.defaultUserScrollCooldown,
            fontSize: pendingProps.fontSize ?? oldProps?.fontSize ?? 1.0,
            textAlign: pendingProps.textAlign ?? oldProps?.textAlign ?? TextAlignment.justify,
            hyphenation: pendingProps.hyphenation ?? oldProps?.hyphenation ?? true,
            paragraphIndent: pendingProps.paragraphIndent ?? oldProps?.paragraphIndent ?? 1.0,
            pageInsetLeft: pendingProps.pageInsetLeft ?? oldProps?.pageInsetLeft ?? 0,
            pageInsetRight: pendingProps.pageInsetRight ?? oldProps?.pageInsetRight ?? 0,
            toolbarInset: pendingProps.toolbarInset ?? oldProps?.toolbarInset ?? 0,
            pageInsetBottom: pendingProps.pageInsetBottom ?? oldProps?.pageInsetBottom ?? 0,
            scrollMode: pendingProps.scrollMode ?? oldProps?.scrollMode ?? false
        )

        props = finalProps
        let scrollModeChanged = oldProps.map { finalProps.scrollMode != $0.scrollMode } ?? false
        let enteredPageLayout = oldProps?.scrollMode == true && !finalProps.scrollMode
        let locatorChangedFromExternalUpdate = finalProps.locator != nil &&
            !isSameLocatorPosition(finalProps.locator, oldProps?.locator) &&
            !isSameLocatorPosition(finalProps.locator, lastEmittedLocator)
        let playbackStarted = finalProps.isPlaying && oldProps?.isPlaying != true
        let layoutChange = EPUBLayoutChange(
            finalProps: finalProps,
            layoutModeChanged: scrollModeChanged,
            enteredPageLayout: enteredPageLayout,
            locatorChangedFromExternalUpdate: locatorChangedFromExternalUpdate,
            playbackStarted: playbackStarted
        )
        let layoutBehavior = layoutBehavior(for: finalProps)

        if finalProps.bookId != oldProps?.bookId || finalProps.customFonts != oldProps?.customFonts {
            destroyNavigator()
            initializeNavigator()
        }

        layoutBehavior.submitModePreferences(on: self, change: layoutChange)
        let shouldNavigateToLocator = layoutBehavior.shouldNavigateToLocator(on: self, change: layoutChange)
        if locatorChangedFromExternalUpdate || finalProps.isPlaying != oldProps?.isPlaying {
        }
        if shouldNavigateToLocator, let locator = finalProps.locator {
            layoutBehavior.navigate(to: locator, on: self)
        } else {
            layoutBehavior.handleExternalLocatorChange(
                on: self,
                change: layoutChange,
                didNavigateToLocator: false
            )
        }

        if finalProps.pageInsetLeft != oldProps?.pageInsetLeft {
            setCssVar("--st-padding-left", "\(finalProps.pageInsetLeft)px")
        }

        if finalProps.pageInsetRight != oldProps?.pageInsetRight {
            setCssVar("--st-padding-right", "\(finalProps.pageInsetRight)px")
        }

        if finalProps.toolbarInset != oldProps?.toolbarInset {
            // Still stamped: the injected script needs to know how much of the
            // viewport the toolbar covers to place the reading anchor.
            setCssVar("--st-padding-top", "\(finalProps.toolbarInset)px")
            applyTopContentInset()
        }

        if finalProps.pageInsetBottom != oldProps?.pageInsetBottom {
            setCssVar("--st-padding-bottom", "\(finalProps.pageInsetBottom)px")
        }

        if finalProps.narrationRecenterDelay != oldProps?.narrationRecenterDelay {
            applyUserScrollCooldown()
        }

        if finalProps.paragraphSpacing != oldProps?.paragraphSpacing {
            setCssVar("--st-para-spacing", "\(finalProps.paragraphSpacing)rem")
            relayoutDecorations()
        }

        // Alignment, hyphenation and indent all reflow the text, so the
        // decoration boxes drawn over it have to be measured again.
        if finalProps.textAlign != oldProps?.textAlign {
            setCssVar("--st-text-align", cssTextAlign(finalProps.textAlign))
            relayoutDecorations()
        }

        if finalProps.hyphenation != oldProps?.hyphenation {
            setCssVar("--st-hyphens", cssHyphens(finalProps.hyphenation))
            relayoutDecorations()
        }

        if finalProps.paragraphIndent != oldProps?.paragraphIndent {
            setCssVar("--st-para-indent", "\(finalProps.paragraphIndent)rem")
            relayoutDecorations()
        }

        // The focus mark is no longer tied to playback: the reader wants to see
        // it while paused, and from the moment the book opens. What it must not
        // follow is their own scrolling, hence the filter -
        // `locatorChangedFromExternalUpdate` is false for the locators we
        // emitted ourselves, which is exactly what a scroll produces.
        if let locator = finalProps.locator,
           locator.locations.fragments.first != nil,
           focusLocator == nil || locatorChangedFromExternalUpdate {
            focusLocator = locator
        }

        if let focus = focusLocator {
            applyReadaloudDecoration(locator: focus)
        }

        // The narration reaching the sentence the reader tapped answers their
        // question for them: the mark and its button go, and the page goes back
        // to following the audio - including the scroll it owed while the offer
        // stood.
        if let pending = pendingPlayFragment,
           finalProps.locator?.locations.fragments.first == pending {
            clearPendingPlay()
        }

        // Starting the audio any other way - the play button, a skip - answers
        // the offer as well, and the page has to be free to follow the
        // narration again. The button itself never gets here: it moves the
        // position first, so the match above has already taken the offer down.
        if layoutChange.playbackStarted {
            clearPendingPlay()
        }

        // Painted again on every update, the same way the focus mark above is:
        // it is what carries a narration colour changed in the settings while
        // the offer is still standing.
        if let pendingLocator = pendingPlayLocator, let pendingFragment = pendingPlayFragment {
            showPendingPlay(locator: pendingLocator, fragment: pendingFragment)
        }

        if props!.isPlaying, let locator = finalProps.locator {
            let newFragment = locator.locations.fragments.first
            let oldFragment = oldProps?.locator?.locations.fragments.first

            layoutBehavior.handlePlayingFragmentChanged(
                on: self,
                change: layoutChange,
                newFragment: newFragment,
                oldFragment: oldFragment
            )
        } else if oldProps?.isPlaying == true {
            // Nothing is being narrated any more, so a recentering still waiting on
            // the cooldown would yank the page for no reason.
            cancelPendingRecenter()
        }

        if props!.highlights != oldProps?.highlights {
            decorateHighlights()
        }

        layoutBehavior.keepPlayingLocatorVisible(
            on: self,
            change: layoutChange,
            didNavigateToLocator: shouldNavigateToLocator
        )
        layoutBehavior.submitReadingPreferences(on: self, change: layoutChange)
        refreshEndOfChapterSpacer()
    }

    /// Re-measures the empty space kept below the last lines of a chapter. Layout
    /// mode, margins and font size all change whether it's needed, and those are
    /// applied to the live document without reloading the injected script.
    func refreshEndOfChapterSpacer() {
        guard navigator != nil else { return }

        Task { @MainActor in
            // Preference changes (font size, margins, layout mode) reflow the
            // document a moment after they're submitted.
            try? await Task.sleep(nanoseconds: 200_000_000)
            // Every loaded chapter, not just the one on screen: the spacer is
            // measured against the text, and the text has just reflowed in all
            // of them.
            evaluateInAllSpreads("""
                (function() {
                    if (!globalThis.storyteller || !storyteller.updateEndOfChapterSpacer) return false;
                    storyteller.updateEndOfChapterSpacer();
                    return true;
                })();
            """)
        }
    }

    // the fuck is this?
    private var didTapWork: DispatchWorkItem?

    public func initializeNavigator() {
        guard let publication = BookService.shared.getPublication(for: props!.bookId) else {
            print("skipping navigator init, publication has not yet been opened")
            return
        }

        let gatesInitialLocatorEmission = shouldGateInitialLocatorEmission(for: props!.locator)
        initialLocatorEmissionInProgress = gatesInitialLocatorEmission

        let resources = Bundle.main.resourceURL!

        let fontFamilyDeclarations = [
            CSSFontFamilyDeclaration(
                fontFamily: FontFamily(rawValue: "OpenDyslexic"),
                fontFaces: [
                    CSSFontFace(
                        file: FileURL(url:resources.appendingPathComponent("OpenDyslexic-Regular.otf"))!,
                        style: .normal, weight: .standard(.normal)
                    ),
                    CSSFontFace(
                        file: FileURL(url:resources.appendingPathComponent("OpenDyslexic-Bold.otf"))!,
                        style: .normal, weight: .standard(.bold)
                    ),
                    CSSFontFace(
                        file: FileURL(url:resources.appendingPathComponent("OpenDyslexic-Italic.otf"))!,
                        style: .italic, weight: .standard(.normal)
                    ),
                    CSSFontFace(
                        file: FileURL(url:resources.appendingPathComponent("OpenDyslexic-Bold-Italic.otf"))!,
                        style: .italic, weight: .standard(.bold)
                    ),
                ]
            ).eraseToAnyHTMLFontFamilyDeclaration(),
            CSSFontFamilyDeclaration(
                fontFamily: FontFamily(rawValue: "Literata"),
                fontFaces: [
                    CSSFontFace(
                        file: FileURL(url:resources.appendingPathComponent("Literata_500Medium.ttf"))!,
                        style: .normal, weight: .standard(.normal)
                    ),
                ]
            ).eraseToAnyHTMLFontFamilyDeclaration(),
        ] + props!.customFonts.map {
            CSSFontFamilyDeclaration(
                fontFamily: FontFamily(rawValue: $0.name),
                fontFaces: [
                    CSSFontFace(
                        file: FileURL(string: $0.uri)!,
                        style: .normal,
                        weight: .variable(200...900)
                    )
            ]).eraseToAnyHTMLFontFamilyDeclaration()
        }

        guard let navigator = try? EPUBNavigatorViewController(
            publication: publication,
            initialLocation: props!.locator,
            config: .init(
                preferences: layoutPreferences(),
                defaults: EPUBDefaults(
                    publisherStyles: false
                ),
                disablePageTurnsWhileScrolling: true,
                decorationTemplates: templates,
                fontFamilyDeclarations: fontFamilyDeclarations
            ),
            httpServer: GCDHTTPServer(assetRetriever: BookService.shared.retriever)
        ) else {
            initialLocatorEmissionInProgress = false
            print("Failed to create Navigator instance")
            return
        }

        navigator.delegate = self
        addSubview(navigator.view)
        self.navigator = navigator

        self.decorateHighlights()
        self.navigator?.observeDecorationInteractions(inGroup: "highlights") { [weak self] event in
            guard let self, let rect = event.rect else {
                return
            }

            // Selecting the highlight is what makes it editable: the reader drags
            // the handles to grow or shrink it, and the menu reads the selection
            // back when a colour is tapped.
            Task {
                let id = event.decoration.id
                var payload: [String: Any] = ["decoration": id, "x": rect.midX, "y": rect.minY]

                if let json = await self.selectHighlight(id: id),
                   let data = json.data(using: .utf8),
                   let span = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                    payload["start"] = span["start"]
                    payload["end"] = span["end"]
                    payload["text"] = span["text"]
                }

                self.onHighlightTap(payload)
            }
        }
        EPUBView.current = self

        if !gatesInitialLocatorEmission {
            Task {
                await emitCurrentLocator()
            }
        }
    }

    public func destroyNavigator() {
        initialLocatorEmissionInProgress = false
        self.navigator?.view.removeFromSuperview()

        if EPUBView.current === self {
            EPUBView.current = nil
        }
    }

    /// Pushes the reading style variables to the document on screen. A spread
    /// view built before the reader changed a setting still carries the value it
    /// was stamped with, so the ones we navigate to are refreshed too.
    func applyReadingStyleVars() {
        setCssVar("--st-padding-left", "\(props!.pageInsetLeft)px")
        setCssVar("--st-padding-right", "\(props!.pageInsetRight)px")
        setCssVar("--st-padding-top", "\(props!.toolbarInset)px")
        setCssVar("--st-padding-bottom", "\(props!.pageInsetBottom)px")
        setCssVar("--st-para-spacing", "\(props!.paragraphSpacing)rem")
        setCssVar("--st-text-align", cssTextAlign(props!.textAlign))
        setCssVar("--st-hyphens", cssHyphens(props!.hyphenation))
        setCssVar("--st-para-indent", "\(props!.paragraphIndent)rem")
    }

    /// ReadiumCSS only forces the user's alignment onto `body`, `p` and `li`, so
    /// we push the value ourselves and widen the selector below.
    func cssTextAlign(_ textAlign: TextAlignment) -> String {
        textAlign == .justify ? "justify" : "left"
    }

    func cssHyphens(_ hyphenation: Bool) -> String {
        hyphenation ? "auto" : "none"
    }

    /// Watchdog. A chapter whose injected script died halfway is not visibly
    /// broken from the native side - the text is there, the narration follows,
    /// the taps work - it simply has no paragraph spacing, no side margins and
    /// no end-of-chapter space, and nothing ever says so. This checks every
    /// loaded chapter and reports only the ones that are wrong, so the next one
    /// of these shows up in the log instead of being guessed at.
    func emitSpreadHealthReport(_ tag: String) {
        let webViews = spreadWebViews()
        guard !webViews.isEmpty else { return }

        let probe = """
            (function () {
                const st = globalThis.storyteller;
                const scroller = document.scrollingElement || document.documentElement;
                const spacer = document.getElementById('storyteller-end-spacer');
                const rootStyle = getComputedStyle(document.documentElement);
                let paraMargin = null;
                let paraAlign = null;
                let paraIndent = null;
                try {
                    let para = null;
                    const selector = (st && st.paragraphSelector) || 'p';
                    for (const node of document.querySelectorAll(selector)) {
                        if (node.textContent.trim().length > 60) { para = node; break; }
                    }
                    if (para) {
                        const style = getComputedStyle(para);
                        paraMargin = style.marginTop;
                        paraAlign = style.textAlign;
                        paraIndent = style.textIndent;
                    }
                } catch (error) {}
                return JSON.stringify({
                    doc: (location.pathname || '').split('/').pop(),
                    hasScript: !!st,
                    ranToEnd: !!(st && st.scriptReachedEnd),
                    scriptError: globalThis.__stScriptError || null,
                    paraStyleEl: !!document.getElementById('storyteller-para-spacing'),
                    marginStyleEl: !!document.getElementById('storyteller-side-margins'),
                    varSpacing: rootStyle.getPropertyValue('--st-para-spacing').trim(),
                    varAlign: rootStyle.getPropertyValue('--st-text-align').trim(),
                    varPadLeft: rootStyle.getPropertyValue('--st-padding-left').trim(),
                    paraMargin: paraMargin,
                    paraAlign: paraAlign,
                    paraIndent: paraIndent,
                    spacerHeight: spacer ? (spacer.style.height || '0px') : 'absent',
                    scrollHeight: scroller.scrollHeight,
                    innerHeight: window.innerHeight,
                    scrollMode: (document.documentElement.getAttribute('style') || '').includes('readium-scroll-on')
                });
            })();
        """

        Task { @MainActor in
            var broken: [String] = []
            for webView in webViews {
                guard
                    let result = try? await webView.evaluateJavaScript(probe),
                    let json = result as? String,
                    let data = json.data(using: .utf8),
                    let report = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
                else { continue }

                // A spread still loading has no script of ours yet, which is not
                // a fault - only one that ran and stopped short is.
                let hasScript = report["hasScript"] as? Bool ?? false
                let ranToEnd = report["ranToEnd"] as? Bool ?? false
                guard hasScript, !ranToEnd else { continue }
                broken.append(json)
            }

            guard !broken.isEmpty else { return }
            self.onDebug([
                "tag": tag,
                "report": "[" + broken.joined(separator: ",") + "]"
            ])
        }
    }

    /// Every web view Readium currently holds, not just the one on screen.
    ///
    /// `EPUBNavigatorViewController.evaluateJavaScript` only ever reaches
    /// `paginationView.currentView`. Readium builds the neighbouring chapters
    /// ahead of time and keeps them alive as long as the reader stays nearby, so
    /// a chapter built before a setting changed keeps the value it was stamped
    /// with - and going back to it shows the old paragraph spacing, the old
    /// margins, the old end-of-chapter space, with no way to get them back short
    /// of touching the setting while that chapter is the one on screen. Anything
    /// that has to hold for the whole book is pushed to all of them.
    func spreadWebViews() -> [WKWebView] {
        guard let navigator = navigator else { return [] }
        return EPUBView.webViews(in: navigator.view)
    }

    static func webViews(in view: UIView) -> [WKWebView] {
        var found: [WKWebView] = []
        if let webView = view as? WKWebView { return [webView] }
        for sub in view.subviews { found.append(contentsOf: webViews(in: sub)) }
        return found
    }

    /// Runs a script in every loaded chapter. The scripts sent this way have to
    /// stand a document that isn't ready yet - a spread view still loading has no
    /// `storyteller` object - so they all guard for it.
    func evaluateInAllSpreads(_ script: String) {
        for webView in spreadWebViews() {
            webView.evaluateJavaScript(script) { _, _ in }
        }
    }

    /// The reader's delay, pushed to the chapters already built. The value is
    /// stamped into the script of every chapter built from now on, but Readium
    /// keeps the neighbouring chapters in memory: they would keep the old one.
    func applyUserScrollCooldown() {
        evaluateInAllSpreads("""
            (function() {
                if (!globalThis.storyteller) return false;
                storyteller.userScrollCooldown = \(Int(userScrollCooldown * 1000));
                return true;
            })();
        """)
    }

    func setCssVar(_ name: String, _ value: String) {
        evaluateInAllSpreads("""
            (function() {
                document.documentElement.style.setProperty('\(name)', '\(value)')
            })();
        """)
    }

    private func propLocatorVisibility(
        _ propLocator: Locator?,
        currentLocator: Locator,
        navigator epubNav: EPUBNavigatorViewController
    ) async -> Bool? {
        if let fragment = propLocator?.locations.fragments.first {
            let result = await epubNav.evaluateJavaScript("""
                (function() {
                    if (!globalThis.storyteller || !storyteller.isFirstClientRectOnScreen) return null;
                    const element = document.getElementById(\(javascriptStringLiteral(fragment)));
                    if (!element || !element.getClientRects()[0]) return null;
                    return storyteller.isFirstClientRectOnScreen(element);
                })();
            """)

            switch result {
            case .failure(let e):
                print(e)
                return nil
            case .success(let anyValue):
                return anyValue as? Bool
            }
        }

        if let progression = propLocator?.locations.progression {
            return await layoutBehavior().isProgressionVisible(
                on: self,
                currentLocator: currentLocator,
                progression: progression
            )
        }

        return nil
    }

    func emitCurrentLocator(suppressIfPropLocatorVisible: Bool = false) async {
        guard let epubNav = navigator else {
            return
        }
        guard let currentLocator = epubNav.currentLocation else {
            return
        }

        let propLocator = props?.locator
        let isPropLocatorOnPage = await propLocatorVisibility(
            propLocator,
            currentLocator: currentLocator,
            navigator: epubNav
        )

        let found = await navigator!.firstVisibleElementLocator()
        let merged = found.map { f in
            currentLocator.copy(locations: {
                $0.fragments = f.locations.fragments
                $0.otherLocations["cssSelector"] = f.locations.cssSelector
            })
        }

        guard let isPropLocatorOnPage else {
            if suppressIfPropLocatorVisible && propLocator != nil {
                return
            }

            emitLocatorChange(merged ?? currentLocator)
            return
        }

        // If the locator specified by the prop is still on the page, don't emit
        // a change event. We haven't actually changed the page.
        if merged == nil && !isPropLocatorOnPage {
            emitLocatorChange(merged ?? currentLocator)
            return
        }

        if isPropLocatorOnPage && suppressIfPropLocatorVisible {
            return
        }

        // If the locator specified by the prop is still on the page,
        // we still need to emit if we're adding fragments that we didn't
        // have initially
        if isPropLocatorOnPage && (props?.locator?.locations.fragments.count ?? 0) > 0 {
            return
        }
        emitLocatorChange(merged ?? currentLocator)
    }

    func go(locator: Locator, scrollAfterNavigation: Bool = false) {
        if locator.href != navigator?.currentLocation?.href {
            changingResource = true
            // The page is about to move a whole chapter under the reader, and
            // the transition plus the scroll that follows it run for about a
            // second. A tap reported during that isn't a tap on the text.
            suppressTapsUntil = Date().addingTimeInterval(1)
        }
        Task {
            _ = await self.navigator!.go(to: locator, options: .animated)
            if scrollAfterNavigation {
                await self.scrollFragmentIntoView(locator: locator, mode: .place)
            }
        }
    }

    /// Re-measures the highlight boxes drawn over the text. They're positioned
    /// once, when they're applied, so anything that reflows the document
    /// underneath them - paragraph spacing especially - leaves them behind.
    func relayoutDecorations() {
        guard navigator != nil else { return }

        Task { @MainActor in
            // The CSS variable lands on the document a moment after it's set.
            try? await Task.sleep(nanoseconds: 200_000_000)
            evaluateInAllSpreads("""
                (function() {
                    if (!globalThis.storyteller || !storyteller.relayoutDecorations) return false;
                    storyteller.relayoutDecorations();
                    return true;
                })();
            """)
        }
    }

    func decorateHighlights() {
        let decorations = props!.highlights.map { highlight in
            let style = Decoration.Style.highlight(tint: highlight.color, isActive: true)
            return Decoration(
                id: highlight.id,
                locator: highlight.locator,
                style: style
            )
        }
        navigator?.apply(decorations: decorations, in: "highlights")
        redrawHighlightsIfMissing(decorations)
    }

    private var highlightsDrawnCheck: Task<Void, Never>?

    /// Highlights applied while the chapter is still settling end up invisible,
    /// in one of two ways. Either the apply lands before the page can take it -
    /// the spread is in the navigator's hands but not ready - and nothing is
    /// drawn at all; or the boxes are drawn but measured against a layout that
    /// was still moving, which leaves them off the words, usually off the screen
    /// entirely. Both look the same to the reader: highlights in the list, none
    /// in the book, until the chapter is loaded again.
    ///
    /// So check twice over the seconds that follow, and answer each case: apply
    /// again for the first - clearing first, since Readium only sends the page
    /// the *difference* with what it already holds, and re-sending the same list
    /// is a difference of nothing - and measure again for the second.
    private func redrawHighlightsIfMissing(_ decorations: [Decoration]) {
        guard let navigator else { return }

        // The list reaches us twice on a cold start: empty while the query has yet
        // to answer, then for real. A check already waiting belongs to the older
        // list, and letting it hold the newer one off would skip the only one that
        // matters.
        highlightsDrawnCheck?.cancel()
        highlightsDrawnCheck = Task {
            for attempt in 0 ..< 4 {
                if Task.isCancelled { return }
                try? await Task.sleep(nanoseconds: attempt == 0 ? 800_000_000 : 2_000_000_000)

                guard let href = navigator.currentLocation?.href else { continue }
                let expected = decorations.filter { $0.locator.href.isEquivalentTo(href) }.count
                guard expected > 0 else { return }

                if let drawn = await drawnHighlightCount(), drawn < expected {
                    navigator.apply(decorations: [], in: "highlights")
                    navigator.apply(decorations: decorations, in: "highlights")
                    continue
                }

                relayoutDecorations()
            }
        }
    }

    /// How many highlights the page has actually drawn - the ones whose text was
    /// found and measured, not the ones the navigator was handed.
    private func drawnHighlightCount() async -> Int? {
        guard let navigator else { return nil }

        let result = await navigator.evaluateJavaScript("""
            (function() {
                if (!globalThis.storyteller || !storyteller.highlightItems) return -1;
                return storyteller.highlightItems().length;
            })();
        """)

        guard case .success(let value) = result, let count = value as? Int, count >= 0 else {
            return nil
        }
        return count
    }

    /// Runs a snippet that returns a JSON string, or nil if the document isn't
    /// ready for it.
    private func evaluateJSONString(_ script: String) async -> String? {
        guard let epubNav = navigator else { return nil }

        let result = await epubNav.evaluateJavaScript(script)
        switch result {
        case .success(let value):
            return value as? String
        case .failure(let error):
            print(error)
            return nil
        }
    }

    /// The character offsets of the current selection and of every highlight
    /// drawn on this chapter. Everything that decides how a highlight is merged,
    /// resized or split is computed from these: two text-quote locators can't be
    /// compared, spans can.
    func getHighlightGeometry() async -> String? {
        await evaluateJSONString("""
            (function() {
                if (!globalThis.storyteller || !storyteller.highlightSpans) return null;
                return JSON.stringify({
                    selection: storyteller.selectionSpan(),
                    highlights: storyteller.highlightSpans()
                });
            })();
        """)
    }

    /// Puts the native selection over a highlight and reports its span.
    func selectHighlight(id: String) async -> String? {
        await evaluateJSONString("""
            (function() {
                if (!globalThis.storyteller || !storyteller.selectHighlight) return null;
                const span = storyteller.selectHighlight(\(javascriptStringLiteral(id)));
                return span ? JSON.stringify(span) : null;
            })();
        """)
    }

    /// Where the page actually sits: the first visible element and how far its
    /// top is from the top of the window. Saved as the reader scrolls, so that
    /// leaving the book and coming back can put the page back as it was rather
    /// than re-anchor the saved locator a third of the way down the screen.
    func getExactPosition() async -> String? {
        let href = navigator?.currentLocation?.href.string ?? ""

        return await evaluateJSONString("""
            (function() {
                if (!globalThis.storyteller || !storyteller.exactPosition) return null;
                const position = storyteller.exactPosition();
                if (!position) return null;
                position.href = \(javascriptStringLiteral(href));
                return JSON.stringify(position);
            })();
        """)
    }

    /// Puts a saved exact position back, taking the same JSON `getExactPosition`
    /// produced. It travels as one string on purpose: an optional `String` and a
    /// mixed argument list were rejected by the bridge, and the failure came
    /// back as a bare `FunctionCallException` naming nothing.
    ///
    /// False while the chapter holding it isn't drawn yet, so the caller can
    /// wait and try again.
    func restoreExactPosition(positionJson: String) async -> Bool {
        guard let epubNav = navigator else { return false }

        guard let data = positionJson.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let offsetTop = json["offsetTop"] as? Double else {
            return false
        }

        let fragmentId = json["fragmentId"] as? String
        let blockIndex = (json["blockIndex"] as? Int) ?? -1
        let idLiteral = fragmentId.map { javascriptStringLiteral($0) } ?? "null"
        let result = await epubNav.evaluateJavaScript("""
            (function() {
                if (!globalThis.storyteller || !storyteller.restoreExactPosition) return false;
                return storyteller.restoreExactPosition(\(idLiteral), \(blockIndex), \(offsetTop));
            })();
        """)

        switch result {
        case .success(let value):
            return (value as? Bool) ?? false
        case .failure(let error):
            print(error)
            return false
        }
    }

    /// Brings a highlight picked out of the list onto the screen. Returns false
    /// while the chapter holding it isn't drawn yet, so the caller can wait.
    func scrollHighlightIntoView(id: String) async -> Bool {
        guard let epubNav = navigator else { return false }

        let result = await epubNav.evaluateJavaScript("""
            (function() {
                if (!globalThis.storyteller || !storyteller.scrollHighlightIntoView) return false;
                return storyteller.scrollHighlightIntoView(\(javascriptStringLiteral(id)));
            })();
        """)

        switch result {
        case .success(let value):
            return (value as? Bool) ?? false
        case .failure(let error):
            print(error)
            return false
        }
    }

    func clearTextSelection() {
        guard let epubNav = navigator else { return }

        Task {
            _ = await epubNav.evaluateJavaScript("""
                (function() {
                    if (!globalThis.storyteller || !storyteller.clearTextSelection) return false;
                    storyteller.clearTextSelection();
                    return true;
                })();
            """)
        }
    }

    /// Turns a span back into a storable locator, the way Readium builds one for
    /// a selection: the current location, carrying the quoted text.
    func buildHighlightLocator(start: Int, end: Int) async -> [String: Any]? {
        guard let currentLocation = navigator?.currentLocation else { return nil }

        guard let json = await evaluateJSONString("""
            (function() {
                if (!globalThis.storyteller || !storyteller.locatorTextForSpan) return null;
                return JSON.stringify(storyteller.locatorTextForSpan(\(start), \(end)));
            })();
        """) else { return nil }

        guard let data = json.data(using: .utf8),
              let parsed = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let highlight = parsed["highlight"] as? String,
              !highlight.isEmpty else { return nil }

        let text = Locator.Text(
            after: parsed["after"] as? String,
            before: parsed["before"] as? String,
            highlight: highlight
        )
        // The context travels beside the locator, never inside it: `Locator.Text`
        // is Readium's, and its before/after are the anchor.
        var result: [String: Any] = [
            "locator": currentLocation.copy(text: { $0 = text }).json,
        ]
        if let contextBefore = parsed["contextBefore"] as? String {
            result["contextBefore"] = contextBefore
        }
        if let contextAfter = parsed["contextAfter"] as? String {
            result["contextAfter"] = contextAfter
        }
        return result
    }

    func applyReadaloudDecoration(locator: Locator) {
        guard let id = locator.locations.fragments.first else {
            return
        }

        let style: Decoration.Style = if props!.readaloudDecoratorStyle == "underline" {
            .underline(tint: props!.foreground.uiColor)
        } else {
            // `isActive` is a sum, not a state: on a highlight template it adds
            // the underline to the fill. The reader picks between a fill and an
            // underline in the settings, so the fill must not draw both.
            .highlight(tint: props!.readaloudColor.uiColor, isActive: false)
        }
        let decoration = Decoration(
            id: id,
            locator: locator,
            style: style)

        navigator?.apply(decorations: [decoration], in: "overlay")
    }

    /// The pale mark under a tapped sentence, and the offer it stands for.
    ///
    /// Deliberately the same shape as the focus mark, in the same colour mixed
    /// most of the way into the page: it reads as "the focus could come here",
    /// which is what the button next to it says in words.
    func showPendingPlay(locator: Locator, fragment: String) {
        pendingPlayFragment = fragment
        pendingPlayLocator = locator

        let style: Decoration.Style = if props!.readaloudDecoratorStyle == "underline" {
            .underline(tint: EPUBView.blend(props!.foreground.uiColor, toward: props!.background.uiColor, amount: EPUBView.pendingPlayFade))
        } else {
            .highlight(
                tint: EPUBView.paleTint(of: props!.readaloudColor.uiColor, page: props!.background.uiColor),
                isActive: false
            )
        }

        let decoration = Decoration(
            id: EPUBView.pendingPlayDecorationId,
            locator: locator,
            style: style
        )

        navigator?.apply(decorations: [decoration], in: EPUBView.pendingPlayGroup)
    }

    func clearPendingPlay() {
        guard pendingPlayFragment != nil else { return }

        pendingPlayFragment = nil
        pendingPlayLocator = nil
        navigator?.apply(decorations: [], in: EPUBView.pendingPlayGroup)
        onSentenceTap(["cleared": true])
    }

    /// The reader's hue at a fixed, faint saturation and brightness.
    private static func paleTint(of color: UIColor, page: UIColor) -> UIColor {
        var hue: CGFloat = 0, saturation: CGFloat = 0, brightness: CGFloat = 0, alpha: CGFloat = 0

        // A grey has no hue to keep - reading one out gives 0, and forcing a
        // saturation onto it would paint the mark red. Mix it into the page
        // instead, which is what every colour used to get.
        guard color.getHue(&hue, saturation: &saturation, brightness: &brightness, alpha: &alpha),
              saturation > 0.05 else {
            return blend(color, toward: page, amount: pendingPlayFade)
        }

        return UIColor(
            hue: hue,
            saturation: pendingPlaySaturation,
            brightness: pendingPlayBrightness,
            alpha: alpha
        )
    }

    private static func blend(_ color: UIColor, toward other: UIColor, amount: CGFloat) -> UIColor {
        var r1: CGFloat = 0, g1: CGFloat = 0, b1: CGFloat = 0, a1: CGFloat = 0
        var r2: CGFloat = 0, g2: CGFloat = 0, b2: CGFloat = 0, a2: CGFloat = 0
        guard color.getRed(&r1, green: &g1, blue: &b1, alpha: &a1),
              other.getRed(&r2, green: &g2, blue: &b2, alpha: &a2) else {
            return color
        }

        let t = min(max(amount, 0), 1)
        return UIColor(
            red: r1 + (r2 - r1) * t,
            green: g1 + (g2 - g1) * t,
            blue: b1 + (b2 - b1) * t,
            alpha: a1
        )
    }

    /// A single tap on a narrated sentence.
    ///
    /// It ranks below the two taps that already mean something else: a tap on a
    /// highlight never reaches here at all (the script returns before posting
    /// anything), and a tap in a side zone at the end of a chapter turns the
    /// page instead - this is only reached once `handleEdgeTap` has said the
    /// side zone means nothing where the reader is.
    func handleSentenceTap(fragment: String?) async {
        guard let fragment, !fragment.isEmpty, let props else {
            onMiddleTouch()
            return
        }

        // Tapping the sentence the focus is already on offers nothing - play
        // starts there anyway - and withdraws any offer standing elsewhere.
        guard focusLocator?.locations.fragments.first != fragment else {
            clearPendingPlay()
            return
        }

        guard let currentLocator = navigator?.currentLocation ?? props.locator,
              let locator = try? await BookService.shared.getLocatorFor(
                  bookId: props.bookId,
                  href: currentLocator.href.string,
                  fragment: fragment
              ) else {
            onMiddleTouch()
            return
        }

        showPendingPlay(locator: locator, fragment: fragment)
        onSentenceTap(["locator": locator.json, "fragment": fragment])
    }

    // ------------------------------------------------------------------
    // The search result mark.
    //
    // A result tapped in the search sheet is marked, not selected: no native
    // handles, no callout menu, nothing to dismiss. It is a pointer, so it goes
    // away the moment the reader moves - and only that: the scroll, the tap or
    // the selection that wipes it still does its own job.
    // ------------------------------------------------------------------

    /// Guards the mark against the scrolling its own arrival causes. Readium
    /// scrolls to the result on its own before we recentre it, and the page
    /// moving under the reader is not the reader moving the page.
    private var searchResultSettledAt: Date = .distantPast
    private var searchResultShown = false

    func showSearchResult(locator: Locator) {
        searchResultShown = true
        searchResultSettledAt = Date().addingTimeInterval(1.5)

        let decoration = Decoration(
            id: EPUBView.searchResultDecorationId,
            locator: locator,
            style: Decoration.Style(
                id: EPUBView.searchResultStyleId,
                config: Decoration.Style.HighlightConfig(
                    tint: EPUBView.searchResultTint,
                    isActive: false
                )
            )
        )

        navigator?.apply(decorations: [decoration], in: EPUBView.searchResultGroup)
    }

    func clearSearchResult() {
        guard searchResultShown, Date() > searchResultSettledAt else { return }

        searchResultShown = false
        navigator?.apply(decorations: [], in: EPUBView.searchResultGroup)
    }

    /// Brings the marked words onto the screen, at the height a narrated
    /// sentence lands at rather than the top edge under the toolbar, where
    /// Readium's own navigation leaves them. False while the chapter holding
    /// the result isn't drawn yet, so the caller can wait.
    func scrollSearchResultIntoView() async -> Bool {
        guard let epubNav = navigator else { return false }

        let result = await epubNav.evaluateJavaScript("""
            (function() {
                if (!globalThis.storyteller || !storyteller.scrollSearchResultIntoView) return false;
                return storyteller.scrollSearchResultIntoView();
            })();
        """)

        switch result {
        case .success(let value):
            let scrolled = (value as? Bool) ?? false
            // The smooth scroll runs on past this call; the scroll events it
            // sends must not read as the reader taking over.
            if scrolled { searchResultSettledAt = Date().addingTimeInterval(1.5) }
            return scrolled
        case .failure(let error):
            print(error)
            return false
        }
    }

    /// Drops a recentering that was postponed by the reader's own scrolling.
    func cancelPendingRecenter() {
        guard let navigator else { return }

        Task {
            _ = await navigator.evaluateJavaScript("""
                (function() {
                    if (!globalThis.storyteller || !storyteller.cancelPendingRecenter) return false;
                    storyteller.cancelPendingRecenter();
                    return true;
                })();
            """)
        }
    }

    /// - Parameter respectUserScroll: when true, the scroll is skipped if the
    ///   reader has scrolled in the last few seconds, so following the narration
    ///   doesn't fight their own scrolling.
    /// - Parameter mode: `follow` leaves the page alone until the fragment falls
    ///   past the trigger height; `place` always brings it to the anchor, which is
    ///   what a deliberate arrival - a chapter reached from the table of contents -
    ///   should do.
    func scrollFragmentIntoView(
        locator: Locator,
        respectUserScroll: Bool = false,
        mode: ScrollPlacementMode = .follow
    ) async {
        guard let id = locator.locations.fragments.first else {
            return
        }


        guard let idData = try? JSONEncoder().encode(id),
              let idJson = String(data: idData, encoding: .utf8) else {
            return
        }

        // This document may have been built after the reader's last scroll -
        // reading on into the next chapter makes a new one - so its own
        // `lastUserScrollAt` would say nobody has ever touched the page.
        let elapsed = userScrollElapsedMilliseconds

        _ = await navigator?.evaluateJavaScript("""
            (function() {
                if (!globalThis.storyteller || !storyteller.scrollElementIntoView) return false;
                if (\(respectUserScroll)) {
                    storyteller.lastUserScrollAt = Math.max(
                        storyteller.lastUserScrollAt,
                        Date.now() - \(elapsed)
                    );
                }
                const element = document.getElementById(\(idJson));
                return storyteller.scrollElementIntoView(element, \(respectUserScroll), '\(mode.rawValue)');
            })();
        """)
    }

    /// Readium says false when there is nowhere to go - the first page of the
    /// book, the last. Nothing happened then, so the tap is free to be an
    /// ordinary one and reach the bottom bar.
    func goFromEdgeTap(forward: Bool) async -> Bool {
        guard let navigator else { return false }

        if forward {
            return await navigator.goForward(options: .animated)
        }
        return await navigator.goBackward(options: .animated)
    }

    /// The chapter on screen, among the ones Readium keeps built. Its
    /// neighbours are laid out beside it inside the pagination view, so the one
    /// whose middle falls inside the navigator is the one being read.
    func currentSpreadWebView() -> WKWebView? {
        guard let navigator else { return nil }
        let bounds = navigator.view.bounds
        return spreadWebViews().first { webView in
            let frame = webView.convert(webView.bounds, to: navigator.view)
            return frame.midX >= bounds.minX && frame.midX <= bounds.maxX
        }
    }

    /// The reader dragging the scroll bar's thumb.
    ///
    /// Moved on the scroll view rather than through `scroller.scrollTop`,
    /// because the toolbar's height is reserved as a *scroll inset* and
    /// JavaScript cannot see it: the document's top boundary sits at
    /// `contentOffset.y == -contentInset.top`, and the whole inset collapses
    /// onto `scrollTop == 0`. Scrubbing to the top in JavaScript therefore
    /// landed on `contentOffset.y == 0`, a toolbar's height too low, with the
    /// first lines of the chapter hidden behind the glass bar. UIScrollView
    /// knows the real range; only the end of the chapter agreed with it.
    func setChapterProgression(_ progression: Double) async {
        guard let navigator else { return }
        let clamped = min(1, max(0, progression))
        // A drag is the reader's gesture like any other: it ends whatever
        // animation was running and re-arms the cooldown that keeps the
        // narration from taking the page back.
        _ = await navigator.evaluateJavaScript("storyteller.noteDragScroll();")

        guard let scrollView = currentSpreadWebView()?.scrollView else {
            _ = await navigator.evaluateJavaScript("storyteller.dragToProgression(\(clamped));")
            return
        }

        // `adjustedContentInset`, not `contentInset`: the scroll view's own
        // boundaries are the adjusted ones. The toolbar's height is reserved as
        // a content inset at the top, and the safe area adds the home
        // indicator's height at the bottom - short by that much, the drag
        // stopped just before the true end of the chapter.
        let inset = scrollView.adjustedContentInset
        let minY = -inset.top
        let maxY = max(minY, scrollView.contentSize.height + inset.bottom - scrollView.bounds.height)
        scrollView.setContentOffset(
            CGPoint(x: scrollView.contentOffset.x, y: minY + (maxY - minY) * CGFloat(clamped)),
            animated: false
        )
    }

    func isAtScrollBoundary(end: Bool) async -> Bool {
        guard let navigator else { return false }

        let boundaryCheck: String
        if end {
            boundaryCheck = "scroller.scrollTop >= maxScrollTop - tolerance"
        } else {
            boundaryCheck = "scroller.scrollTop <= tolerance"
        }

        let result = await navigator.evaluateJavaScript("""
            (function() {
                const scroller = document.scrollingElement || document.documentElement;
                const viewportHeight = window.innerHeight;
                const maxScrollTop = Math.max(0, scroller.scrollHeight - viewportHeight);
                const tolerance = 1;

                return \(boundaryCheck);
            })();
        """)

        switch result {
        case .success(let value):
            return (value as? Bool) ?? false
        case .failure(let e):
            print(e)
            return false
        }
    }

    fileprivate func isScrollProgressionVisible(progression: Double) async -> Bool? {
        guard let navigator else { return nil }

        let result = await navigator.evaluateJavaScript("""
            (function() {
                const scroller = document.scrollingElement || document.documentElement;
                const viewportHeight = window.innerHeight;
                const visibleTopProgression = scroller.scrollHeight > 0
                    ? scroller.scrollTop / scroller.scrollHeight
                    : 0;
                const visibleBottomProgression = scroller.scrollHeight > 0
                    ? (scroller.scrollTop + viewportHeight) / scroller.scrollHeight
                    : 1;

                return \(progression) >= visibleTopProgression &&
                    \(progression) <= visibleBottomProgression;
            })();
        """)

        switch result {
        case .success(let value):
            return value as? Bool
        case .failure(let e):
            print(e)
            return nil
        }
    }

    fileprivate func isPagedProgressionVisible(
        currentLocator: Locator,
        progression: Double
    ) async -> Bool? {
        guard let navigator else { return nil }

        let result = await navigator.evaluateJavaScript("""
            (function() {
                const maxScreenX = window.orientation === 0 || window.orientation == 180
                        ? screen.width
                        : screen.height;

                function snapOffset(offset) {
                    const value = offset + 1;

                    return value - (value % maxScreenX);
                }

                const documentWidth = document.scrollingElement.scrollWidth;
                const currentPageStart = snapOffset(documentWidth * \(currentLocator.locations.progression ?? 0.0));
                const currentPageEnd = currentPageStart + maxScreenX;
                return \(progression) * documentWidth >= currentPageStart &&
                    \(progression) * documentWidth < currentPageEnd;
            })();
        """)

        switch result {
        case .success(let value):
            return value as? Bool
        case .failure(let e):
            print(e)
            return nil
        }
    }

    func getFragmentPageProportion(fragmentId: String) async -> [String: Any]? {
        guard let navigator = navigator else { return nil }

        let result = await navigator.evaluateJavaScript("""
            (function() {
                return storyteller.getFragmentPageProportion("\(fragmentId)");
            })();
        """)

        switch result {
        case .success(let value):
            guard let dict = value as? [String: Any] else { return nil }
            return dict
        case .failure(let e):
            print(e)
            return nil
        }
    }

    /// The passage the reading settings preview renders. Only the fragment being
    /// narrated is passed along - with the audio stopped there is no "current
    /// sentence", and the extractor falls back to what is on screen.
    func getPreviewPassage() async -> String? {
        guard let navigator = navigator else { return nil }

        let fragmentId = (props?.isPlaying == true)
            ? (props?.locator?.locations.fragments.first ?? "")
            : ""

        let result = await navigator.evaluateJavaScript("""
            (function() {
                return storyteller.getPreviewPassage("\(fragmentId)");
            })();
        """)

        switch result {
        case .success(let value):
            return value as? String
        case .failure(let e):
            print(e)
            return nil
        }
    }

    func handleClipChanged(fragmentId: String) {
        guard let props else { return }

        layoutBehavior().handlePlayingFragmentChanged(
            on: self,
            change: EPUBLayoutChange(
                finalProps: props,
                layoutModeChanged: false,
                enteredPageLayout: false,
                locatorChangedFromExternalUpdate: false,
                playbackStarted: false
            ),
            newFragment: fragmentId,
            oldFragment: nil
        )
    }

    fileprivate func schedulePagedClipChanged(fragmentId: String) {
        Task {
            guard let result = await getFragmentPageProportion(fragmentId: fragmentId) else { return }
            guard let crossesPage = result["crossesPage"] as? Bool, crossesPage else { return }
            guard let proportion = result["proportionOnCurrentPage"] as? Double else { return }

            await AudiobookPlayerActor.shared.scheduleClipEvent(
                fragmentId: fragmentId,
                fragmentProgress: proportion
            ) { [weak self] in
                guard let self else { return }

                Task {
                    guard await self.layoutBehavior().supportsPagedClipScheduling else { return }

                    let result = await self.getFragmentPageProportion(fragmentId: fragmentId)
                    // check necessary to avoid going forward again if user manually moved the page
                    let overflowsRight = (result?["crossesPage"] as? Bool) ?? false

                    if overflowsRight {
                        // not animated
                        await self.navigator?.goForward()
                    }
                }
            }
        }
    }

    override func layoutSubviews() {
        registerForegroundObserver()
        guard let navigatorView = self.navigator?.view else {
            print("layoutSubviews called before navigator was instantiated")
            return
        }

        navigatorView.frame = bounds
    }

}

extension EPUBView: UIGestureRecognizerDelegate {
    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        true
    }
}

extension EPUBView: WKScriptMessageHandler {
    /// Everything the reader can do to the page themselves. Any of them puts a
    /// search result mark away, before the message goes on to be handled as it
    /// always was.
    private static let searchResultDismissingMessages: Set<String> = [
        "storytellerUserScroll",
        "storytellerScroll",
        "storytellerDoubleClick",
        "storytellerMiddleTouch",
        "storytellerNavPrev",
        "storytellerNavNext",
        "storytellerSelectionChanged",
        "storytellerSelectionCleared",
    ]

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) -> Void {
        if EPUBView.searchResultDismissingMessages.contains(message.name) {
            clearSearchResult()
        }

        // Scrolling puts the offer away: the reader has moved on. Only their own
        // gestures reach here - the script filters out the scrolling we do
        // ourselves - so the narration's own moves never dismiss it.
        if message.name == "storytellerUserScroll" || message.name == "storytellerScroll" {
            clearPendingPlay()
        }

        // Handled before the task: it only stamps a date, and the cooldown it
        // feeds is read synchronously when props change.
        if message.name == "storytellerUserScroll" {
            noteUserScroll()
            return
        }

        // Not in `searchResultDismissingMessages`, and deliberately: this one
        // fires for the narration's own scrolling too, which must not put a
        // search result mark away.
        if message.name == "storytellerProgress" {
            guard let json = message.body as? String,
                  let data = json.data(using: .utf8),
                  let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
            onScrollProgress(payload)
            return
        }

        Task {
            switch message.name {
                case "storytellerDoubleClick":
                    guard let fragment = message.body as? String else { return }
                    // The script already cleared its own copy; ours has to go
                    // with it, or the chapter change this asks for is refused.
                    self.clearUserScroll()
                    // A double tap acts rather than asks, so any standing offer
                    // is answered by it.
                    self.clearPendingPlay()
                    guard let currentLocator = navigator?.currentLocation ?? props!.locator else { return }

                    guard let locator = try? await BookService.shared.getLocatorFor(bookId: props!.bookId, href: currentLocator.href.string, fragment: fragment) else {
                        return
                    }

                    self.onDoubleTouch(locator.json)
                case "storytellerSelectionCleared":
                    onSelection(["cleared": true])
                case "storytellerSelectionChanged":
                    guard let json = message.body as? String,
                          let data = json.data(using: .utf8),
                          let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
                    onSelection(payload)
                case "storytellerNavPrev", "storytellerNavNext":
                    guard !self.tapsAreSuppressed else { return }
                    // A side tap only navigates where navigating is all it could
                    // mean - at the very edge of a chapter. Anywhere else it is a
                    // tap like any other, and the bottom bar takes it.
                    let forward = message.name == "storytellerNavNext"
                    let navigated = await self.layoutBehavior().handleEdgeTap(on: self, forward: forward)
                    if !navigated {
                        await self.handleSentenceTap(fragment: message.body as? String)
                    }
                case "storytellerScroll":
                    guard let direction = message.body as? String else { return }
                    self.onScroll(["direction": direction])
                case "storytellerMiddleTouch":
                    guard !self.tapsAreSuppressed else { return }
                    await self.handleSentenceTap(fragment: message.body as? String)
                case "storytellerInitialLocatorReady":
                    await self.emitInitialCurrentLocatorIfReady()
                default:
                    return
            }
        }
    }
}

extension EPUBView: EPUBNavigatorDelegate {
    /// The toolbar floats over the web view, which covers the whole screen, so
    /// the first lines of a chapter would sit under it. Readium reserves that
    /// space as a scroll inset in scroll mode - not as document content - so the
    /// text starts below the toolbar and the scroll simply stops there. Padding
    /// the document instead would put a stretch of blank *inside* the page, which
    /// the reader can scroll up into.
    func navigatorContentInset(_ navigator: VisualNavigator) -> UIEdgeInsets? {
        return UIEdgeInsets(top: CGFloat(props?.toolbarInset ?? 0), left: 0, bottom: 0, right: 0)
    }

    /// Readium only recomputes the inset when its own settings change, and the
    /// toolbar is measured after the first spread is built, so push the new value
    /// onto the spreads that already exist.
    ///
    /// Only onto the web views' own scroll views. Readium lays the chapters out
    /// inside a `PaginationView`, which is itself a scroll view, and that one is
    /// found first by any search through the hierarchy. Giving *it* a top inset
    /// pushes every chapter down as a block: the text starts a toolbar's height
    /// below the toolbar, and the top of it is cut off by the edge of the view.
    /// It also sticks, since nothing else ever writes that inset back.
    ///
    /// In paged mode Readium reserves the space by moving the web view instead
    /// (`EPUBReflowableSpreadView.updateContentInset`) and keeps the inset at
    /// zero, so writing one here would count the toolbar twice.
    func applyTopContentInset() {
        guard props?.scrollMode == true else { return }
        let top = CGFloat(props?.toolbarInset ?? 0)
        for webView in spreadWebViews() {
            let scrollView = webView.scrollView
            guard scrollView.contentInset.top != top else { continue }
            let wasAtTop = scrollView.contentOffset.y <= -scrollView.contentInset.top + 1
            scrollView.contentInset.top = top
            if wasAtTop {
                scrollView.contentOffset.y = -top
            }
        }
    }

    /// The selection itself is reported from the injected script, on every
    /// `selectionchange`: the menu has to follow the reader dragging the handles,
    /// and a selection we set ourselves - tapping a highlight - never asks for a
    /// menu at all. This stays only to keep the system's own callout hidden.
    func navigator(_ navigator: any SelectableNavigator, shouldShowMenuForSelection selection: Selection) -> Bool {
        return false
    }

    func navigator(_ navigator: EPUBNavigatorViewController, setupUserScripts userContentController: WKUserContentController) {

        guard let currentLocator = props!.locator else {
            return
        }

        let fragments = BookService.shared.getFragments(for: props!.bookId, locator: currentLocator)

        let jsFragmentsArray = javascriptStringArrayLiteral(fragments.map(\.fragmentId))
        let initialLocatorHref = javascriptStringLiteral(currentLocator.href.string)

        let scriptSource = """
            globalThis.storyteller = {};
            // One throw anywhere below and every statement after it is silently
            // gone from this document - no paragraph spacing, no margins, no
            // end-of-chapter spacer - while the reader sees only a chapter that
            // looks wrong. WebKit strips a user script's uncaught errors to
            // "Script error." with no line, so catch it here where the object
            // still carries its message and stack, and let `spreadHealthReport`
            // surface it.
            try {
            storyteller.doubleClickTimeout = null;
            storyteller.touchMoved = false;
            // The sentence a single tap landed on, handed to the click listener
            // below. The click it dispatches is a clone fired at the parent, so
            // the element that was touched is no longer its target by then.
            storyteller.pendingTapFragment = null;

            storyteller.touchStartHandler = (event) => {
                storyteller.touchMoved = false;
            }

            storyteller.touchMoveHandler = (event) => {
                storyteller.touchMoved = true;
            }

            storyteller.touchEndHandler = (event) => {
                if (storyteller.touchMoved || !document.getSelection().isCollapsed || event.changedTouches.length !== 1) return;

                event.bubbles = true
                event.clientX = event.changedTouches[0].clientX
                event.clientY = event.changedTouches[0].clientY
                const clone = new MouseEvent('click', event);
                event.stopImmediatePropagation();
                event.preventDefault();

                if (storyteller.doubleClickTimeout) {
                    clearTimeout(storyteller.doubleClickTimeout);
                    storyteller.doubleClickTimeout = null;
                    // The cooldown is there to keep the narration from fighting a
                    // reader who is scrolling. A double tap is that same reader
                    // asking to be taken somewhere, so it ends the cooldown -
                    // otherwise a tap right after scrolling does nothing at all,
                    // and the sentence stays wherever it was on screen.
                    storyteller.lastUserScrollAt = 0;
                    storyteller.pendingTapFragment = null;
                    window.webkit.messageHandlers.storytellerDoubleClick.postMessage(event.currentTarget.id);
                    return
                }

                const element = event.currentTarget;

                storyteller.doubleClickTimeout = setTimeout(() => {
                    storyteller.doubleClickTimeout = null;
                    storyteller.pendingTapFragment = element.id || null;
                    element.parentElement.dispatchEvent(clone);
                }, 350);
            }

            storyteller.observer = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        entry.target.addEventListener('touchstart', storyteller.touchStartHandler)
                        entry.target.addEventListener('touchmove', storyteller.touchMoveHandler)
                        entry.target.addEventListener('touchend', storyteller.touchEndHandler)
                    } else {
                        entry.target.removeEventListener('touchstart', storyteller.touchStartHandler)
                        entry.target.removeEventListener('touchmove', storyteller.touchMoveHandler)
                        entry.target.removeEventListener('touchend', storyteller.touchEndHandler)
                    }
                })
            }, {
                threshold: [0],
            })

            document.addEventListener('click', (event) => {
                // Read and cleared first thing, whichever way this listener
                // leaves: a tap that turns out to belong to a link or a
                // highlight must not leave its sentence behind for the next one.
                const tappedFragment = storyteller.pendingTapFragment;
                storyteller.pendingTapFragment = null;

                if (event.target.closest('a')) return;
                // A tap that lands on a highlight belongs to the highlight: Readium's
                // own click listener reports the decoration right after this one, and
                // the menu that opens must not have to fight a page turn or the player
                // sliding back in behind it.
                if (storyteller.decorationAtPoint(event.clientX, event.clientY)) return;
                // Where the tap fell is all this reports. Whether the side zones
                // mean anything is the native side's call: they only navigate at
                // the edge of a chapter, and otherwise fall back to a plain tap.
                if (event.clientX <= window.innerWidth * 0.2) {
                    window.webkit.messageHandlers.storytellerNavPrev.postMessage(tappedFragment);
                } else if (event.clientX >= window.innerWidth * 0.8) {
                    window.webkit.messageHandlers.storytellerNavNext.postMessage(tappedFragment);
                } else {
                    window.webkit.messageHandlers.storytellerMiddleTouch.postMessage(tappedFragment);
                }
            })

            storyteller.lastScrollY = null;
            storyteller.scrollDirection = null;
            storyteller.lastScrollEmit = 0;
            storyteller.suppressScrollUntil = 0;
            storyteller.lastUserScrollAt = 0;
            storyteller.lastUserScrollPost = 0;
            // How long the narration stops recentering the text after the reader
            // scrolls, so their scroll isn't fought over. The reader sets it;
            // stamped here for chapters built later, and pushed to the ones
            // already built whenever it changes.
            storyteller.userScrollCooldown = \(Int(userScrollCooldown * 1000));

            // This document dies with the chapter; the cooldown must not. The
            // native view keeps the same timestamp, hands it back to whatever
            // document comes next, and refuses to change chapter while it runs.
            storyteller.noteUserScroll = function noteUserScroll() {
                const now = Date.now();
                storyteller.lastUserScrollAt = now;
                if (now - storyteller.lastUserScrollPost < 200) return;
                storyteller.lastUserScrollPost = now;
                window.webkit.messageHandlers.storytellerUserScroll.postMessage(null);
            }

            // Scrolls we start ourselves (following the narration, jumping to a
            // double tapped sentence) aren't the reader dragging the page, so they
            // must not be reported as scrolling.
            storyteller.programmaticScrollTarget = null;
            storyteller.programmaticScrollDeadline = 0;

            storyteller.programmaticScrollStalls = 0;

            storyteller.beginProgrammaticScroll = function beginProgrammaticScroll(target) {
                storyteller.programmaticScrollTarget = typeof target === 'number' ? target : null;
                storyteller.programmaticScrollStalls = 0;
                storyteller.programmaticScrollDeadline = Date.now() + 3000;
                storyteller.suppressScrollUntil = Date.now() + 1200;
            }

            // The reader taking the page over ends the previous animation's claim
            // on the scroll events still to come.
            storyteller.endProgrammaticScroll = function endProgrammaticScroll() {
                storyteller.programmaticScrollTarget = null;
                storyteller.programmaticScrollDeadline = 0;
                storyteller.suppressScrollUntil = 0;
            }

            // ---------------------------------------------------------------
            // Where we are in the chapter, for the scroll bar on the right edge.
            //
            // Two paths, not one. The bar only shows itself when the reader is
            // the one moving the page, but its thumb has to keep up with the
            // narration's own scrolling too - otherwise it lies about the
            // position the moment it is shown again. So progress is reported
            // for every scroll, and `user` says whose scroll it was; showing the
            // bar is the TypeScript side's decision.
            //
            // Heights come from `readableHeight()`, never from `innerHeight`:
            // the viewport starts behind the top bar, and the bar can only span
            // what the reader can actually see.
            // ---------------------------------------------------------------
            storyteller.lastProgressPost = 0;
            storyteller.progressTrailingTimer = null;

            storyteller.postProgress = function postProgress(user, force) {
                const now = Date.now();
                if (!force && now - storyteller.lastProgressPost < 32) {
                    // The last event of a flick is the one that says where the
                    // page came to rest, so it must not be the one thrown away
                    // by the throttle.
                    if (storyteller.progressTrailingTimer) {
                        clearTimeout(storyteller.progressTrailingTimer);
                    }
                    storyteller.progressTrailingTimer = setTimeout(function () {
                        storyteller.progressTrailingTimer = null;
                        storyteller.postProgress(user, true);
                    }, 60);
                    return;
                }
                storyteller.lastProgressPost = now;
                const scroller = document.scrollingElement || document.documentElement;
                const maxScrollTop = Math.max(0, scroller.scrollHeight - window.innerHeight);
                window.webkit.messageHandlers.storytellerProgress.postMessage(JSON.stringify({
                    scrollTop: scroller.scrollTop,
                    maxScrollTop: maxScrollTop,
                    readableHeight: storyteller.readableHeight(),
                    user: !!user
                }));
            };

            // The reader dragging the thumb. It is as much their gesture as a
            // swipe, so it ends whatever animation was running and re-arms the
            // cooldown that keeps the narration from taking the page back.
            storyteller.noteDragScroll = function noteDragScroll() {
                storyteller.endProgrammaticScroll();
                storyteller.noteUserScroll();
            };

            // Fallback only: the scrubbing itself is done on the native scroll
            // view, which is the only place the toolbar's scroll inset exists.
            storyteller.dragToProgression = function dragToProgression(ratio) {
                const scroller = document.scrollingElement || document.documentElement;
                const maxScrollTop = Math.max(0, scroller.scrollHeight - window.innerHeight);
                const clamped = Math.min(1, Math.max(0, ratio));
                storyteller.noteDragScroll();
                scroller.scrollTop = maxScrollTop * clamped;
            };

            storyteller.handleScroll = () => {
                const scroller = document.scrollingElement || document.documentElement;
                const y = scroller.scrollTop;

                if (storyteller.lastScrollY === null) {
                    storyteller.lastScrollY = y;
                    storyteller.postProgress(false);
                    return;
                }

                const now = Date.now();

                // A smooth scroll over a long distance easily outlasts any fixed
                // window, and its tail then reads as the reader scrolling: the
                // cooldown re-arms itself and the narration never recenters again.
                // Follow the animation to its target instead of timing it.
                if (storyteller.programmaticScrollTarget !== null) {
                    // A frame where nothing moved is how a scroll that cannot
                    // reach its target - already at the bottom - is let go of,
                    // instead of holding the claim until the deadline. But a
                    // smooth scroll also stalls for a frame mid-flight, and
                    // releasing the claim there hands the rest of our own
                    // animation over as the reader's scrolling: the recentering
                    // cooldown re-arms itself, and the scroll bar shows itself
                    // just as the text arrives. Two stalled frames in a row
                    // mean it has really stopped; one means nothing.
                    if (y === storyteller.lastScrollY) {
                        storyteller.programmaticScrollStalls += 1;
                    } else {
                        storyteller.programmaticScrollStalls = 0;
                    }

                    const settled = Math.abs(y - storyteller.programmaticScrollTarget) <= 2 ||
                        storyteller.programmaticScrollStalls >= 2 ||
                        now > storyteller.programmaticScrollDeadline;
                    // Either way the next few frames are ours: an animation
                    // still running is obviously ours, and one that has just
                    // landed can emit a frame or two more.
                    storyteller.suppressScrollUntil = now + 250;
                    if (settled) {
                        storyteller.endProgrammaticScroll();
                        storyteller.suppressScrollUntil = now + 250;
                    }
                    storyteller.lastScrollY = y;
                    storyteller.postProgress(false);
                    return;
                }

                if (now < storyteller.suppressScrollUntil) {
                    storyteller.lastScrollY = y;
                    storyteller.postProgress(false);
                    return;
                }

                const delta = y - storyteller.lastScrollY;
                storyteller.postProgress(true);
                // Anything the reader moves, however slight, pauses the recentering.
                if (Math.abs(delta) >= 1) {
                    storyteller.noteUserScroll();
                }
                if (Math.abs(delta) < 8) return;

                storyteller.lastScrollY = y;

                // Report every gesture, not just changes of direction: scrolling down
                // twice in a row has to hide the player both times.
                const direction = delta > 0 ? 'down' : 'up';
                if (direction === storyteller.scrollDirection && now - storyteller.lastScrollEmit < 300) return;

                storyteller.scrollDirection = direction;
                storyteller.lastScrollEmit = now;
                window.webkit.messageHandlers.storytellerScroll.postMessage(direction);
            }

            window.addEventListener('scroll', storyteller.handleScroll, { passive: true });

            // A drag counts as scrolling from the first move, before the scroll
            // events (and their momentum tail) arrive.
            document.addEventListener('touchmove', () => {
                storyteller.endProgrammaticScroll();
                storyteller.noteUserScroll();
            }, { passive: true });

            // ---------------------------------------------------------------
            // Highlights are compared in text offsets, never as locators.
            //
            // A stored highlight is a Readium locator: a text quote, matched back
            // onto the document when it is drawn. Two quotes can't be compared,
            // so everything that decides whether highlights overlap - merging,
            // splitting, growing - happens here, in character offsets into
            // `document.body.textContent`. That is the same space Readium cuts
            // its own selection locators from, so a span converted back with
            // `locatorTextForSpan` resolves to exactly the words it came from.
            // ---------------------------------------------------------------

            storyteller.highlightItems = function highlightItems() {
                if (!globalThis.readium || !readium.getDecorations) return [];
                const group = readium.getDecorations('highlights');
                if (!group || !group.items) return [];
                return group.items.filter((item) => item && item.range && item.decoration);
            }

            // Measured with a range rather than walked, so an element boundary -
            // which is what a selection spanning paragraphs hands us - is counted
            // the same way as an offset inside a text node.
            storyteller.textOffsetOfPoint = function textOffsetOfPoint(node, offset) {
                const range = document.createRange();
                range.selectNodeContents(document.body);
                try {
                    range.setEnd(node, offset);
                } catch (_) {
                    return null;
                }
                return range.toString().length;
            }

            storyteller.spanOfRange = function spanOfRange(range) {
                const start = storyteller.textOffsetOfPoint(range.startContainer, range.startOffset);
                const end = storyteller.textOffsetOfPoint(range.endContainer, range.endOffset);
                if (start === null || end === null || end <= start) return null;
                return { start: start, end: end };
            }

            storyteller.rangeOfSpan = function rangeOfSpan(start, end) {
                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
                const range = document.createRange();
                let position = 0;
                let started = false;
                let node;
                while ((node = walker.nextNode())) {
                    const length = node.data.length;
                    if (!started && position + length >= start) {
                        range.setStart(node, start - position);
                        started = true;
                    }
                    if (started && position + length >= end) {
                        range.setEnd(node, end - position);
                        return range;
                    }
                    position += length;
                }
                return null;
            }

            storyteller.selectionSpan = function selectionSpan() {
                const selection = document.getSelection();
                if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
                const range = selection.getRangeAt(0);
                const span = storyteller.spanOfRange(range);
                if (!span) return null;
                const rect = range.getBoundingClientRect();

                // Words selected inside a highlight are that highlight being
                // edited, however the selection was made. Without this, selecting
                // by hand inside one would offer to lay a second highlight over
                // the same words.
                const enclosing = storyteller.highlightSpans().find((highlight) =>
                    span.start >= highlight.start && span.end <= highlight.end) || null;

                return {
                    start: span.start,
                    end: span.end,
                    text: selection.toString(),
                    x: rect.left + rect.width / 2,
                    y: rect.top,
                    enclosingHighlight: enclosing
                };
            }

            storyteller.highlightSpans = function highlightSpans() {
                return storyteller.highlightItems().map((item) => {
                    const span = storyteller.spanOfRange(item.range);
                    if (!span) return null;
                    return { id: item.decoration.id, start: span.start, end: span.end };
                }).filter(Boolean);
            }

            // Puts the native selection over a highlight, so tapping it hands the
            // reader the same handles they would get by selecting the words
            // themselves - dragging them is how a highlight is resized.
            storyteller.selectHighlight = function selectHighlight(id) {
                const item = storyteller.highlightItems().find((candidate) => candidate.decoration.id === id);
                if (!item) return null;
                const selection = document.getSelection();
                if (!selection) return null;
                selection.removeAllRanges();
                selection.addRange(item.range.cloneRange());
                return storyteller.selectionSpan();
            }

            // Sends the reader to a highlight picked out of the list. A Range
            // measures like an element - both answer getClientRects - so it settles
            // at the same height as a sentence being narrated, rather than at the
            // top edge under the toolbar, where Readium's own scroll leaves it.
            storyteller.scrollHighlightIntoView = function scrollHighlightIntoView(id) {
                const item = storyteller.highlightItems().find((candidate) => candidate.decoration.id === id);
                if (!item) return false;

                storyteller.scrollElementIntoView(item.range, false, 'place');
                return true;
            }

            // The words a search result matched, marked in their own decoration
            // group so the reader's highlights are left alone. Only ever one at
            // a time, and only while the chapter holding it is drawn.
            storyteller.searchResultItem = function searchResultItem() {
                if (!globalThis.readium || !readium.getDecorations) return null;
                const group = readium.getDecorations('search');
                if (!group || !group.items) return null;
                return group.items.find((item) => item && item.range && item.decoration) || null;
            }

            storyteller.scrollSearchResultIntoView = function scrollSearchResultIntoView() {
                const item = storyteller.searchResultItem();
                if (!item) return false;

                storyteller.scrollElementIntoView(item.range, false, 'place');
                return true;
            }

            storyteller.clearTextSelection = function clearTextSelection() {
                const selection = document.getSelection();
                if (selection) selection.removeAllRanges();
            }

            storyteller.decorationAtPoint = function decorationAtPoint(x, y) {
                for (const item of storyteller.highlightItems()) {
                    for (const rect of item.range.getClientRects()) {
                        if (x >= rect.left - 2 && x <= rect.right + 2 &&
                            y >= rect.top - 2 && y <= rect.bottom + 2) {
                            return item;
                        }
                    }
                }
                return null;
            }

            // The context a locator carries, cut the way Readium cuts it for a
            // selection (200 characters, trimmed to whole words). Anything else
            // and the quote could resolve onto a different occurrence.
            storyteller.locatorTextForSpan = function locatorTextForSpan(start, end) {
                const text = document.body.textContent;
                let before = text.slice(Math.max(0, start - 200), start);
                const wordStart = before.search(/\\P{L}\\p{L}/gu);
                if (wordStart !== -1) before = before.slice(wordStart + 1);
                let after = text.slice(end, Math.min(text.length, end + 200));
                const wordEnd = Array.from(after.matchAll(/\\p{L}\\P{L}/gu)).pop();
                if (wordEnd !== undefined && wordEnd.index > 1) after = after.slice(0, wordEnd.index + 1);
                const context = storyteller.blockContext(text, start, end);
                return {
                    highlight: text.slice(start, end),
                    before: before,
                    after: after,
                    contextBefore: context ? context.before : null,
                    contextAfter: context ? context.after : null,
                };
            }

            // The nearest ancestor that starts a line of its own. Found by
            // computed display, never by tag name: a book may make its
            // paragraphs out of anything at all.
            storyteller.blockAncestor = function blockAncestor(node) {
                let element = node.nodeType === 1 ? node : node.parentElement;
                while (element && element !== document.body) {
                    const display = getComputedStyle(element).display;
                    // 'inline-block' and 'inline-flex' still sit in the line.
                    if (display && display.indexOf('inline') !== 0 && display !== 'contents') return element;
                    element = element.parentElement;
                }
                return document.body;
            }

            // The context the highlights list shows, cut at the paragraph.
            //
            // The `before`/`after` above are Readium's own cut and cannot move:
            // they are what re-anchors the quote onto the document later. But
            // they run straight through paragraph boundaries, because
            // `textContent` glues blocks together with nothing in between - an
            // epigraph and the chapter opening after it come back as one
            // unbroken sentence. So this walks out to the enclosing block
            // instead, which is the boundary the reader actually sees.
            //
            // A book with no block structure to speak of could hand us the whole
            // chapter, hence the ceiling; a cut there is marked with an ellipsis
            // so the list knows it is not looking at a real paragraph start.
            storyteller.blockContext = function blockContext(text, start, end) {
                const range = storyteller.rangeOfSpan(start, end);
                if (!range) return null;
                const startBlock = storyteller.blockAncestor(range.startContainer);
                const endBlock = storyteller.blockAncestor(range.endContainer);
                const blockStart = storyteller.textOffsetOfPoint(startBlock, 0);
                const blockEnd = storyteller.textOffsetOfPoint(endBlock, endBlock.childNodes.length);
                if (blockStart === null || blockEnd === null) return null;

                const limit = 400;
                let before = text.slice(Math.max(Math.min(blockStart, start), start - limit), start);
                if (blockStart < start - limit) {
                    const wordStart = before.search(/\\P{L}\\p{L}/u);
                    before = '\\u2026' + (wordStart === -1 ? before : before.slice(wordStart + 1));
                }
                let after = text.slice(end, Math.min(Math.max(blockEnd, end), end + limit));
                if (blockEnd > end + limit) {
                    const wordEnd = Array.from(after.matchAll(/\\p{L}\\P{L}/gu)).pop();
                    after = (wordEnd === undefined ? after : after.slice(0, wordEnd.index + 1)) + '\\u2026';
                }
                return { before: before, after: after };
            }

            // Reported after the dust settles, never per event: selecting a
            // highlight to edit it drops the old selection and installs the new one
            // in the same breath, and the empty moment in between would otherwise
            // read as the reader dismissing the menu they just opened.
            //
            // The menu follows the selection as the handles are dragged, because
            // what tapping a colour does to a highlight depends on where they are
            // when it is tapped.
            document.addEventListener('selectionchange', () => {
                clearTimeout(storyteller.selectionChangeTimeout);

                storyteller.selectionChangeTimeout = setTimeout(() => {
                    const span = storyteller.selectionSpan();

                    if (!span) {
                        window.webkit.messageHandlers.storytellerSelectionCleared.postMessage(null);
                        return;
                    }

                    window.webkit.messageHandlers.storytellerSelectionChanged.postMessage(JSON.stringify(span));
                }, 100);
            });

            storyteller.isEntirelyOnScreen = function isEntirelyOnScreen(element) {
                const rects = element.getClientRects()
                return Array.from(rects).every((rect) => {
                    const isVerticallyWithin = rect.bottom >= 0 && rect.top <= window.innerHeight;
                    const isHorizontallyWithin = rect.right >= 0 && rect.left <= window.innerWidth;
                    return isVerticallyWithin && isHorizontallyWithin;
                });
            }

            storyteller.isFirstClientRectOnScreen = function isFirstClientRectOnScreen(element) {
                if (!element) return false;

                const rect = element.getClientRects()[0];
                if (!rect) return false;

                const isVerticallyWithin = rect.bottom >= 0 && rect.top <= window.innerHeight;
                const isHorizontallyWithin = rect.right >= 0 && rect.left <= window.innerWidth;
                return isVerticallyWithin && isHorizontallyWithin;
            }

            storyteller.notifyInitialLocatorReady = function notifyInitialLocatorReady(expectedHref) {
                let posted = false;

                const decode = (value) => {
                    try {
                        return decodeURIComponent(value);
                    } catch (_) {
                        return value;
                    }
                };

                const currentResourceMatches = () => {
                    const expected = decode(expectedHref.split("#")[0]).replace(/^\\/+/, "");
                    if (!expected) return true;

                    const pageHref = decode(window.location.href.split("#")[0]);
                    return pageHref.endsWith(expected) || pageHref.endsWith(`/${expected}`);
                };

                if (!currentResourceMatches()) return;

                const post = () => {
                    if (posted) return;
                    posted = true;

                    window.webkit.messageHandlers.storytellerInitialLocatorReady.postMessage(null);
                };

                // Readium's scrollTo* helpers mutate scroll state synchronously.
                // Wait two frames so WebKit has a layout/paint opportunity before
                // Swift measures whether the original prop locator is visible.
                const postAfterLayout = () => requestAnimationFrame(() => requestAnimationFrame(post));

                const wrapInitialNavigationFunction = (name) => {
                    if (!globalThis.readium || typeof readium[name] !== "function") return;
                    if (readium[name].storytellerInitialLocatorReadyWrapped) return;

                    const original = readium[name];
                    const wrapped = function(...args) {
                        const result = original.apply(this, args);
                        postAfterLayout();
                        return result;
                    };
                    wrapped.storytellerInitialLocatorReadyWrapped = true;
                    readium[name] = wrapped;
                };

                wrapInitialNavigationFunction("scrollToId");
                wrapInitialNavigationFunction("scrollToLocator");
                wrapInitialNavigationFunction("scrollToPosition");
            }

            storyteller.notifyInitialLocatorReady(\(initialLocatorHref));

            storyteller.isUserScrolling = function isUserScrolling() {
                return Date.now() - storyteller.lastUserScrollAt < storyteller.userScrollCooldown;
            }

            // Following the narration uses two heights, not one, so the page
            // holds still for several sentences and then moves once, like turning
            // a page:
            //  - nothing moves while the sentence being read stays above the
            //    trigger, low on the screen;
            //  - crossing it scrolls the sentence up to the landing height, just
            //    below the toolbar.
            // A single anchor is what made every new sentence nudge the page.
            storyteller.recenterTriggerRatio = 0.70;
            storyteller.readingLandingRatio = 0.12;

            // Deliberate arrivals - a highlight picked from the list, a chapter
            // reached from the table of contents - aren't following anything, so
            // they keep the single anchor they always had.
            storyteller.placementAnchorRatio = 0.35;

            // Every one of those ratios is measured against the READABLE part of
            // the screen, not the window. The toolbar floats over the top of the
            // WebView and the text scrolls underneath it, so JavaScript's y = 0
            // sits BEHIND the bar - `innerHeight * 0.12` puts a sentence under the
            // toolbar rather than just below it. These ratios were chosen back
            // when a stray `marginTop` prop pushed the whole view down and y = 0
            // did mean "below the bar"; removing it (the Liquid Glass session) is
            // what moved the landing height up. The bar's height is already in the
            // page as `--st-padding-top`, so nothing new has to cross the bridge.
            storyteller.readableTop = function readableTop() {
                const raw = getComputedStyle(document.documentElement)
                    .getPropertyValue('--st-padding-top');
                const value = parseFloat(raw);
                return Number.isFinite(value) && value > 0 ? value : 0;
            };

            storyteller.readableHeight = function readableHeight() {
                return Math.max(1, window.innerHeight - storyteller.readableTop());
            };

            // Where an element sits vertically: the top and bottom of everything it
            // covers. A sentence spans several lines, and the two edges are what the
            // two heights are measured against - its bottom crossing the trigger is
            // what makes it late, its top is what lands under the toolbar.
            storyteller.elementBounds = function elementBounds(element) {
                if (!element) return null;

                const rects = Array.from(element.getClientRects())
                    .filter((rect) => rect.width > 0 && rect.height > 0);
                if (rects.length === 0) return null;

                return {
                    top: Math.min(...rects.map((rect) => rect.top)),
                    bottom: Math.max(...rects.map((rect) => rect.bottom)),
                };
            }

            // A recentering the cooldown turns away leaves the narrated sentence
            // wherever it was, and nothing brings it back until the *next* sentence
            // starts - a whole sentence of drift, or none at all if the reader keeps
            // nudging the page. Remember what we couldn't reach and retry it the
            // moment the cooldown lapses.
            storyteller.pendingRecenterId = null;
            storyteller.pendingRecenterTimeout = null;

            storyteller.cancelPendingRecenter = function cancelPendingRecenter() {
                storyteller.pendingRecenterId = null;
                if (storyteller.pendingRecenterTimeout) {
                    clearTimeout(storyteller.pendingRecenterTimeout);
                    storyteller.pendingRecenterTimeout = null;
                }
            }

            storyteller.scheduleRecenter = function scheduleRecenter(id) {
                if (!id) return;

                storyteller.pendingRecenterId = id;
                if (storyteller.pendingRecenterTimeout) {
                    clearTimeout(storyteller.pendingRecenterTimeout);
                }

                const wait = Math.max(
                    50,
                    storyteller.lastUserScrollAt + storyteller.userScrollCooldown - Date.now()
                );
                storyteller.pendingRecenterTimeout = setTimeout(() => {
                    storyteller.pendingRecenterTimeout = null;

                    const pendingId = storyteller.pendingRecenterId;
                    if (!pendingId) return;

                    // The reader scrolled again while we waited: the cooldown moved,
                    // so wait it out from where it now ends.
                    if (storyteller.isUserScrolling()) {
                        storyteller.scheduleRecenter(pendingId);
                        return;
                    }

                    storyteller.pendingRecenterId = null;
                    storyteller.scrollElementIntoView(document.getElementById(pendingId), false);
                }, wait);
            }

            // `mode` is 'follow' - keeping up with the narration, which holds
            // still until the sentence falls past the trigger - or 'place', which
            // always brings the element to the placement anchor.
            storyteller.scrollElementIntoView = function scrollElementIntoView(element, respectUserScroll, mode) {
                if (!element) return false;
                if (respectUserScroll && storyteller.isUserScrolling()) {
                    storyteller.scheduleRecenter(element.id);
                    return false;
                }

                // Whatever we were waiting to come back to, this is newer.
                storyteller.cancelPendingRecenter();

                const bounds = storyteller.elementBounds(element);
                if (bounds === null) return false;

                const viewportHeight = window.innerHeight;
                const readableTop = storyteller.readableTop();
                const readableHeight = storyteller.readableHeight();
                const deadZone = Math.min(36, Math.max(16, readableHeight * 0.04));

                let delta;
                if (mode === 'place') {
                    const anchor = readableTop + (readableHeight * storyteller.placementAnchorRatio);
                    delta = (bounds.top + ((bounds.bottom - bounds.top) / 2)) - anchor;
                } else {
                    // Anything not entirely on screen has to be fetched whatever
                    // height it sits at: reading backwards, a tap on a sentence
                    // that has already scrolled past, a sentence taller than the
                    // screen. That exception aside, following only ever moves the
                    // page forwards.
                    // Half-hidden behind the toolbar is not visible: measuring
                    // this from 0 would count a sentence the reader cannot read
                    // as already placed, and it would never come back down.
                    const fullyVisible = bounds.top >= readableTop && bounds.bottom <= viewportHeight;
                    const trigger = readableTop + (readableHeight * storyteller.recenterTriggerRatio);
                    if (fullyVisible && bounds.bottom <= trigger) {
                        return false;
                    }

                    delta = bounds.top - (readableTop + (readableHeight * storyteller.readingLandingRatio));
                    if (fullyVisible && delta < 0) return false;
                }

                if (Math.abs(delta) < deadZone) return false;

                const scroller = document.scrollingElement || document.documentElement;
                const maxScrollTop = Math.max(0, scroller.scrollHeight - viewportHeight);
                const targetScrollTop = Math.min(maxScrollTop, Math.max(0, scroller.scrollTop + delta));

                if (Math.abs(targetScrollTop - scroller.scrollTop) < 1) return false;

                storyteller.beginProgrammaticScroll(targetScrollTop);

                try {
                    scroller.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
                } catch (_) {
                    scroller.scrollTop = targetScrollTop;
                }
                return true;
            }

            // ---------------------------------------------------------------
            // The exact reading position: what is on screen, measured.
            //
            // The saved locator names an element; it doesn't say where on the
            // screen that element was, and putting it back at the narration's
            // anchor (35% down) walks the reader a third of a screen backwards
            // every time the reader is rebuilt - which is what leaving for the
            // library and coming back does. So remember the first visible
            // element AND how far its top sat from the top of the window, and
            // put it back at the same distance.
            storyteller.visibleBox = function visibleBox(element) {
                if (!element) return null;

                const rects = Array.from(element.getClientRects())
                    .filter((rect) => rect.width > 0 && rect.height > 0);
                if (rects.length === 0) return null;

                return {
                    top: Math.min(...rects.map((rect) => rect.top)),
                    bottom: Math.max(...rects.map((rect) => rect.bottom)),
                };
            };

            storyteller.exactPosition = function exactPosition() {
                // A read-aloud book gives us fragments, which survive a reflow.
                const fragmentIds = storyteller.fragmentIds || [];
                for (const fragmentId of fragmentIds) {
                    const box = storyteller.visibleBox(document.getElementById(fragmentId));
                    if (!box || box.bottom <= 0) continue;
                    return { fragmentId: fragmentId, blockIndex: -1, offsetTop: box.top };
                }

                // A plain ebook has none: fall back on the reader's own blocks,
                // by their order in the chapter.
                const blocks = document.querySelectorAll(storyteller.topLevelBlockSelector);
                for (let index = 0; index < blocks.length; index++) {
                    const box = storyteller.visibleBox(blocks[index]);
                    if (!box || box.bottom <= 0) continue;
                    return { fragmentId: null, blockIndex: index, offsetTop: box.top };
                }

                return null;
            };

            storyteller.restoreExactPosition = function restoreExactPosition(fragmentId, blockIndex, offsetTop) {
                let element = fragmentId ? document.getElementById(fragmentId) : null;
                if (!element && blockIndex >= 0) {
                    const blocks = document.querySelectorAll(storyteller.topLevelBlockSelector);
                    element = blocks[blockIndex] || null;
                }

                const box = storyteller.visibleBox(element);
                if (!box) return false;

                const scroller = document.scrollingElement || document.documentElement;
                const maxScrollTop = Math.max(0, scroller.scrollHeight - window.innerHeight);
                const target = Math.min(
                    maxScrollTop,
                    Math.max(0, scroller.scrollTop + (box.top - offsetTop))
                );

                // Ours, not a gesture: this must not arm the cooldown that stops
                // the narration from recentering.
                storyteller.beginProgrammaticScroll(target);
                scroller.scrollTop = target;
                return true;
            };

            readium.findFirstVisibleLocator = function findFirstVisibleLocator() {
                let firstVisibleFragmentId = null;

                for (const fragmentId of storyteller.fragmentIds) {
                    const element = document.getElementById(fragmentId);
                    if (!element) continue;
                    if (storyteller.isEntirelyOnScreen(element)) {
                        firstVisibleFragmentId = fragmentId
                        break
                    }
                }

                if (firstVisibleFragmentId === null) return null;

                return {
                    href: "#",
                    type: "application/xhtml+xml",
                    locations: {
                        cssSelector: `#${firstVisibleFragmentId}`,
                        fragments: [firstVisibleFragmentId]
                    },
                    text: {
                        highlight: document.getElementById(firstVisibleFragmentId).textContent,
                    },
                };
            }

            // The fragments stamped here are the ones for the chapter the reader
            // is on, and this script runs in every web view Readium builds -
            // including the neighbouring chapters it prepares ahead of time,
            // whose documents hold none of these ids. `getElementById` gives back
            // null for each of them, and `observe(null)` throws: everything below
            // this line - the paragraph spacing rule, the side margins, the
            // end-of-chapter spacer - would never be defined in those documents.
            // `locationDidChange` re-stamps the right fragments once a chapter is
            // actually shown, so dropping the misses here costs nothing.
            storyteller.observeFragments = function observeFragments(ids) {
                storyteller.fragmentIds = ids;
                for (const id of ids) {
                    const element = document.getElementById(id);
                    if (element) storyteller.observer.observe(element);
                }
            }

            storyteller.observeFragments(\(jsFragmentsArray));

            storyteller.getFragmentPageProportion = function getFragmentPageProportion(fragmentId) {
                const element = document.getElementById(fragmentId);
                if (!element) return null;

                const rects = Array.from(element.getClientRects());
                if (rects.length === 0) return null;

                const viewportWidth = window.innerWidth;
                let visibleWidth = 0;
                let totalWidth = 0;
                let overflowsRight = false;

                for (const rect of rects) {
                    totalWidth += rect.width;

                    if (rect.right > viewportWidth) {
                        overflowsRight = true;
                    }

                    if (rect.left >= 0 && rect.right <= viewportWidth) {
                        visibleWidth += rect.width;
                    } else if (rect.left < viewportWidth && rect.right > 0) {
                        const visibleLeft = Math.max(rect.left, 0);
                        const visibleRight = Math.min(rect.right, viewportWidth);
                        visibleWidth += visibleRight - visibleLeft;
                    }
                }

                if (totalWidth === 0) return null;

                const proportion = visibleWidth / totalWidth;
                return { crossesPage: overflowsRight, proportionOnCurrentPage: proportion };
            }

            // Every chapter is a fresh document. `setCssVar` can only reach the web
            // view that's on screen, so a spread view built for another chapter -
            // Readium builds the neighbours ahead of time - would come up with none
            // of these variables set, and every `var()` below it would be invalid:
            // no margins, no paragraph spacing, and no way to get them back without
            // touching the setting again. Stamp them from here, where the values
            // are read fresh for each spread view.
            storyteller.applyReadingStyle = function applyReadingStyle(style) {
                for (const [name, value] of Object.entries(style)) {
                    document.documentElement.style.setProperty(name, value);
                }
            }

            storyteller.applyReadingStyle({
                '--st-padding-left': '\(props!.pageInsetLeft)px',
                '--st-padding-right': '\(props!.pageInsetRight)px',
                '--st-padding-top': '\(props!.toolbarInset)px',
                '--st-padding-bottom': '\(props!.pageInsetBottom)px',
                '--st-para-spacing': '\(props!.paragraphSpacing)rem',
                '--st-text-align': '\(cssTextAlign(props!.textAlign))',
                '--st-hyphens': '\(cssHyphens(props!.hyphenation))',
                '--st-para-indent': '\(props!.paragraphIndent)rem'
            });

            // ---------------------------------------------------------------
            // Selectors. Read this before adding a rule.
            //
            // Every reading setting that has ever broken in this file broke the
            // same way: the rule named a tag, and a book used a different one.
            // ReadiumCSS styles `p`, `li` and `body`, so alignment, indent and
            // paragraph spacing all did nothing on the many EPUBs - Calibre
            // conversions especially - that build paragraphs out of `<div>`.
            // The side margins went on `body.firstElementChild`, which is the
            // whole chapter only when the book wraps its content in a container;
            // where it does not, the setting indented the first paragraph and
            // left the rest of the chapter alone.
            //
            // So: never name a tag in a new rule. Compose it from the selectors
            // below, which describe blocks by their shape and role. If a new one
            // is needed, define it here beside them rather than inline, so the
            // exclusions below can never drift apart from it.
            // ---------------------------------------------------------------

            // Readium draws its decorations - highlights, underlines, the
            // read-aloud marker - as absolutely positioned bare `<div>`s among
            // the book's own content, which makes them indistinguishable from
            // paragraphs by shape alone. Give one a margin and every box slides
            // off the words it marks. Nothing we style may ever touch them.
            storyteller.notDecoration =
                ':not([data-writing-mode])' +
                ':not([id^="r2-decoration"])' +
                ':not([class*="readium-highlight"])' +
                ':not([class*="readium-underline"])';

            // Not ours either: the spacer that lets the last lines of a chapter
            // rise off the bottom of the screen.
            storyteller.notOurs = ':not(#storyteller-end-spacer)' + storyteller.notDecoration;

            // A paragraph is any block that holds text and no other block - the
            // shape, not the tag. Hung off `storyteller` because the reading
            // settings preview reuses it: it has to pick out the same blocks these
            // rules treat as paragraphs, or it would show the reader text styled
            // by rules that never applied to it.
            storyteller.paragraphSelector =
                'p, blockquote, div' + storyteller.notOurs +
                ':not(:has(p, div, blockquote, ul, ol, dl, table, section, article, figure, h1, h2, h3, h4, h5, h6))';

            // Whatever the book hangs directly off `body`: one wrapper in some
            // books, every paragraph in others. Anything that lays out the page as
            // a whole - the side margins - belongs here rather than on a guess
            // about which of the two shapes this book uses.
            storyteller.topLevelBlockSelector =
                'body > *' + storyteller.notOurs + ':not(style):not(script)';

            // Vertical spacing is the one thing the first block genuinely is: the
            // top of the chapter.
            document.body.firstElementChild.style.paddingBottom = "var(--st-padding-bottom)";

            if (!document.getElementById('storyteller-side-margins')) {
                const sideMarginStyle = document.createElement('style');
                sideMarginStyle.id = 'storyteller-side-margins';
                sideMarginStyle.textContent =
                    storyteller.topLevelBlockSelector + ' {' +
                    '  margin-left: var(--st-padding-left) !important;' +
                    '  margin-right: var(--st-padding-right) !important;' +
                    '}';
                document.head.appendChild(sideMarginStyle);
            }

            if (!document.getElementById('storyteller-para-spacing')) {
                const paraSpacingStyle = document.createElement('style');
                paraSpacingStyle.id = 'storyteller-para-spacing';
                const paragraphSelector = storyteller.paragraphSelector;

                // Hyphenation left to itself breaks words that are too short to be
                // worth breaking, strands two letters on a line, and stacks hyphens
                // into a visible ladder down the right edge. These three limits are
                // the printer's conventions for avoiding that, and they are not worth
                // exposing as settings - nobody wants a "minimum letters before the
                // hyphen" slider. `-webkit-` names cover WebKit's older syntax.
                paraSpacingStyle.textContent =
                    'html, body {' +
                    '  -webkit-hyphens: var(--st-hyphens) !important;' +
                    '  hyphens: var(--st-hyphens) !important;' +
                    '}' +
                    'html, body, ' + paragraphSelector + ', li {' +
                    '  -webkit-hyphenate-limit-before: 3;' +
                    '  -webkit-hyphenate-limit-after: 3;' +
                    '  -webkit-hyphenate-limit-lines: 2;' +
                    '  hyphenate-limit-chars: 6 3 3;' +
                    '  hyphenate-limit-lines: 2;' +
                    '  hyphenate-limit-zone: 8%;' +
                    '}' +
                    paragraphSelector + ' {' +
                    '  margin-top: var(--st-para-spacing) !important;' +
                    '  margin-bottom: var(--st-para-spacing) !important;' +
                    '  text-align: var(--st-text-align) !important;' +
                    '  text-indent: var(--st-para-indent) !important;' +
                    '  -webkit-hyphens: var(--st-hyphens) !important;' +
                    '  hyphens: var(--st-hyphens) !important;' +
                    '}' +
                    // text-indent inherits, so an inline-block inside a paragraph
                    // would start indented too.
                    //
                    // ReadiumCSS resets `:first-letter` here as well; we must NOT.
                    // Merely naming that pseudo-element makes WebKit build a separate
                    // first-letter box, and the first character then reports a bogus
                    // geometry - measured on a paragraph whose W really sits at x=16
                    // and is 24px wide, the Range for that same character came back
                    // as x=39, 8px wide. A selection handle hit-tests that geometry,
                    // so the first word of every paragraph became unselectable, and
                    // decorations drawn over it would land off the words too.
                    // text-indent does not apply to ::first-letter anyway - it is not
                    // a block container - so the reset was buying nothing.
                    paragraphSelector + ' * {' +
                    '  text-indent: 0 !important;' +
                    '}';
                document.head.appendChild(paraSpacingStyle);
            }

            // Picks the passage the reading settings preview shows. The reader
            // recognises the page they just left, which is the whole point of the
            // preview: they watch a setting act on text they were actually reading.
            //
            // Called once, when the settings open. The result is frozen from there
            // on - re-extracting as settings change would move the text under the
            // reader's finger, which is exactly what the preview exists to avoid.
            storyteller.getPreviewPassage = function getPreviewPassage(fragmentId) {
                const paragraphs = Array.from(
                    document.querySelectorAll(storyteller.paragraphSelector)
                ).filter((el) => el.textContent.trim().length > 0);
                if (paragraphs.length === 0) return null;

                let startIndex = -1;

                // Narration wins: that sentence is what the reader is looking at.
                // Back up to the top of its paragraph so the preview still opens on
                // a clean first line rather than mid-sentence.
                if (fragmentId) {
                    const fragment = document.getElementById(fragmentId);
                    if (fragment) {
                        startIndex = paragraphs.findIndex((el) => el.contains(fragment));
                    }
                }

                // Otherwise the first paragraph that *begins* on screen.
                if (startIndex === -1) {
                    startIndex = paragraphs.findIndex((el) => {
                        const top = el.getBoundingClientRect().top;
                        return top >= 0 && top < window.innerHeight;
                    });
                }

                // Nothing begins on screen: the reader is inside one long paragraph
                // that fills the viewport. Show it from its start.
                if (startIndex === -1) {
                    startIndex = paragraphs.findIndex((el) => {
                        const box = el.getBoundingClientRect();
                        return box.top < 0 && box.bottom > 0;
                    });
                }

                if (startIndex === -1) startIndex = 0;

                // Collect forwards until there is comfortably more text than the
                // panel can hold. A passage that fits would leave the fade at the
                // bottom empty, and the fade is what shows the text carries on.
                const container = document.createElement('div');
                let length = 0;
                for (let i = startIndex; i < paragraphs.length && length < 1500; i++) {
                    const clone = paragraphs[i].cloneNode(true);
                    clone.removeAttribute('style');
                    clone.removeAttribute('id');
                    // The preview cannot style `p` and hope: this book's
                    // paragraphs are `<div>`s, the next one's may be something
                    // else again. Name them here, where we already know which
                    // blocks count as paragraphs.
                    clone.setAttribute('class', 'st-p');
                    container.appendChild(clone);
                    length += paragraphs[i].textContent.trim().length;
                }

                // Anything that would draw a box, fetch a file or invite a tap has no
                // place in a preview. Links are unwrapped rather than dropped so the
                // sentence they sit in stays whole.
                container
                    .querySelectorAll('img, svg, picture, video, audio, sup, sub, br + br')
                    .forEach((el) => el.remove());
                container.querySelectorAll('a').forEach((el) => {
                    el.replaceWith(...el.childNodes);
                });

                const text = container.textContent.trim();
                if (text.length < 80) return null;

                // The preview has to look like the page the reader just left, and
                // the geometry it needs to match is the product of ReadiumCSS, our
                // own rules and the publisher's stylesheet all interacting. Rather
                // than try to reconstruct that from the settings - the fastest way
                // to a preview that quietly disagrees with the reader - measure what
                // the text actually ended up with and let the preview scale from
                // there.
                const sample = paragraphs[startIndex];
                const style = getComputedStyle(sample);
                const box = sample.getBoundingClientRect();
                const rootSize = parseFloat(
                    getComputedStyle(document.documentElement).fontSize
                );

                // As a share of the width rather than in pixels: the preview panel
                // is not guaranteed to be as wide as the reader, and a margin that
                // is right in pixels but wrong in proportion still reads as wrong.
                const width = window.innerWidth;

                // The specimen at the top of the preview is meant to sit at the
                // size of a chapter title, so take that from the book rather than
                // inventing one.
                const heading = document.querySelector('h1, h2, h3');
                const headingStyle = heading ? getComputedStyle(heading) : null;

                return JSON.stringify({
                    html: container.innerHTML,
                    metrics: {
                        paddingLeftRatio: box.left / width,
                        paddingRightRatio: (width - box.right) / width,
                        rootFontSize: rootSize,
                        fontSize: parseFloat(style.fontSize),
                        lineHeight: parseFloat(style.lineHeight),
                        headingSize: headingStyle
                            ? parseFloat(headingStyle.fontSize)
                            : null,
                        headingWeight: headingStyle ? headingStyle.fontWeight : null,
                        headingLetterSpacing: headingStyle
                            ? headingStyle.letterSpacing
                            : null
                    }
                });
            }

            // Decorations are positioned in document coordinates when they're
            // applied. Changing paragraph spacing reflows the text under them, so
            // the boxes have to be measured again.
            storyteller.relayoutDecorations = function relayoutDecorations() {
                if (!globalThis.readium || !readium.getDecorations) return;
                for (const group of ['overlay', 'highlights', 'pendingPlay']) {
                    const decorations = readium.getDecorations(group);
                    if (decorations && decorations.requestLayout) decorations.requestLayout();
                }
            }

            // Without it the last lines of a chapter stay glued to the bottom of the
            // screen. This empty element lets them rise just below the middle, which
            // reads as an ending. Scroll mode only: in paged mode it would add a page.
            // It has to be an element: ReadiumCSS sets `padding` on body with
            // !important, which beats any inline padding of ours.
            // The floor: even a chapter whose last lines already sit high enough
            // keeps some air below them, so the ending reads as an ending.
            storyteller.endOfChapterSpacerRatio = 0.4;

            // The bottom of the last thing the chapter has to say, in document
            // coordinates. Scrolling can never bring that edge higher than the
            // document's own end allows, so it tells us how much room is missing.
            storyteller.lastContentBottom = function lastContentBottom() {
                const scroller = document.scrollingElement || document.documentElement;

                let bottom = null;
                for (const id of (storyteller.fragmentIds || [])) {
                    const elementBounds = storyteller.elementBounds(document.getElementById(id));
                    if (elementBounds !== null) bottom = elementBounds.bottom;
                }

                // Books without alignment fragments, and chapters whose last words
                // aren't narrated, still need the room: fall back to whatever the
                // document ends with.
                if (bottom === null) {
                    const blocks = document.body.querySelectorAll(
                        'p, blockquote, div, li, h1, h2, h3, h4, h5, h6'
                    );
                    for (let i = blocks.length - 1; i >= 0; i--) {
                        if (blocks[i].id === 'storyteller-end-spacer') continue;
                        const elementBounds = storyteller.elementBounds(blocks[i]);
                        if (elementBounds !== null) {
                            bottom = elementBounds.bottom;
                            break;
                        }
                    }
                }
                if (bottom === null) return null;

                return bottom + scroller.scrollTop;
            }

            storyteller.updateEndOfChapterSpacer = function updateEndOfChapterSpacer() {
                let spacer = document.getElementById('storyteller-end-spacer');
                if (!spacer) {
                    spacer = document.createElement('div');
                    spacer.id = 'storyteller-end-spacer';
                    spacer.setAttribute('aria-hidden', 'true');
                    document.body.appendChild(spacer);
                }

                const scroller = document.scrollingElement || document.documentElement;
                const viewportHeight = window.innerHeight;

                // This runs on every preference change and every props update, at
                // times when the reader may be in the middle of a smooth scroll.
                // So it measures around the spacer rather than collapsing it first:
                // shortening the document, even for an instant, makes the browser
                // pull the scroll position back to fit and cancels any scrolling
                // under way. Nothing here may touch the scroll position.
                const currentHeight = parseFloat(spacer.style.height) || 0;
                const contentHeight = scroller.scrollHeight - currentHeight;

                const setHeight = function setHeight(height) {
                    const rounded = Math.max(0, Math.round(height));
                    if (rounded === Math.round(currentHeight)) return;

                    // Shrinking is the one case that can still drag the scroll
                    // position back, so it's the one case worth guarding.
                    const previousScrollTop = scroller.scrollTop;
                    spacer.style.height = rounded + 'px';
                    if (rounded < currentHeight && scroller.scrollTop !== previousScrollTop) {
                        const maxScrollTop = Math.max(0, scroller.scrollHeight - viewportHeight);
                        scroller.scrollTop = Math.min(previousScrollTop, maxScrollTop);
                    }
                }

                const isScrollMode = (document.documentElement.getAttribute('style') || '')
                    .includes('readium-scroll-on');
                // In paged mode the spacer would add a page of its own, and a
                // chapter that already fits on screen has no end to scroll to.
                if (!isScrollMode || contentHeight <= viewportHeight + 1) {
                    setHeight(0);
                    return;
                }

                let height = storyteller.readableHeight() * storyteller.endOfChapterSpacerRatio;

                // Without enough document below it, the scroller runs out of travel
                // and the last sentences stay pinned to the bottom of the screen.
                // The last sentence of a chapter stops at the trigger rather than
                // riding up to the landing height: room for a whole screen of
                // emptiness at the end of every chapter is too high a price, and
                // the narration ends there anyway.
                const bottom = storyteller.lastContentBottom();
                if (bottom !== null) {
                    // The distance from the trigger line down to the bottom of
                    // the window - the travel the last sentence still needs to
                    // reach it. Measured the same way the trigger itself is, so
                    // the two can't drift apart.
                    const needed = viewportHeight
                        - (storyteller.readableTop()
                            + (storyteller.readableHeight() * storyteller.recenterTriggerRatio));
                    height = Math.max(height, needed - (contentHeight - bottom));
                }

                setHeight(height);
            }

            storyteller.updateEndOfChapterSpacer();
            // The scroll mode flag and the final layout both land after this script
            // runs, so keep re-measuring until the document settles.
            window.addEventListener('load', storyteller.updateEndOfChapterSpacer);
            window.addEventListener('resize', storyteller.updateEndOfChapterSpacer);
            window.addEventListener('orientationchange', storyteller.updateEndOfChapterSpacer);
            new MutationObserver(() => storyteller.updateEndOfChapterSpacer())
                .observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
            setTimeout(storyteller.updateEndOfChapterSpacer, 300);
            setTimeout(storyteller.updateEndOfChapterSpacer, 1500);

            // Everything below is a repair for highlights that arrive before the
            // page can draw them. It goes last, and inside a guard, so that a
            // mistake in it can never take the reading experience down with it.
            try {
                // Readium draws nothing for a decoration whose style it hasn't been
                // taught yet: `registerDecorationTemplates` fills that registry, and
                // a decoration that lands first is kept - range and all, so it can
                // still be tapped and scrolled to - but no box is ever painted for
                // it. On a cold start our highlights routinely win that race, and
                // the reader sees them in the list and nowhere in the book.
                //
                // Templates are registered once per chapter, right before Readium
                // hands the page its own decorations, so redrawing at that moment
                // catches every highlight that got there early.
                storyteller.redrawDecorationsWithTemplates = function redrawDecorationsWithTemplates() {
                    if (!globalThis.readium || typeof readium.registerDecorationTemplates !== 'function') return false;
                    if (readium.registerDecorationTemplates.storytellerRedrawWrapped) return true;

                    const original = readium.registerDecorationTemplates;
                    const wrapped = function(...args) {
                        const result = original.apply(this, args);
                        requestAnimationFrame(() => storyteller.relayoutDecorations());
                        return result;
                    };
                    wrapped.storytellerRedrawWrapped = true;
                    readium.registerDecorationTemplates = wrapped;
                    return true;
                }

                // Kept as a named function rather than an expression called on the
                // spot: an assignment followed by a parenthesis reads as a call,
                // and the whole script dies on the TypeError.
                storyteller.armDecorationRedraw = function armDecorationRedraw(attempt) {
                    if (storyteller.redrawDecorationsWithTemplates()) return;
                    if (attempt > 50) return;
                    setTimeout(() => storyteller.armDecorationRedraw(attempt + 1), 100);
                }

                storyteller.armDecorationRedraw(0);

                // Readium attaches the box it builds for a highlight inside a
                // `requestAnimationFrame`. On a cold start that frame never comes -
                // the web view isn't drawing yet - so the boxes are built, complete,
                // and never put on the page. Everything else about them works, which
                // is why such a highlight can still be tapped and scrolled to while
                // being nowhere to be seen. Laying out again reschedules the attach,
                // and by then the view is live.
                window.addEventListener('load', () => {
                    requestAnimationFrame(() => storyteller.relayoutDecorations());
                });
                setTimeout(() => storyteller.relayoutDecorations(), 1200);

            } catch (error) {
                storyteller.decorationRedrawError = String(error);
            }

            storyteller.scriptReachedEnd = true;
            } catch (error) {
                globalThis.__stScriptError = String(error) +
                    ' || ' + String((error && error.stack) || '').split('\\n').slice(0, 3).join(' <- ');
            }
        """

        userContentController.addUserScript(WKUserScript(source: scriptSource, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        userContentController.add(self, name: "storytellerDoubleClick")
        userContentController.add(self, name: "storytellerNavPrev")
        userContentController.add(self, name: "storytellerNavNext")
        userContentController.add(self, name: "storytellerMiddleTouch")
        userContentController.add(self, name: "storytellerScroll")
        userContentController.add(self, name: "storytellerUserScroll")
        userContentController.add(self, name: "storytellerProgress")
        userContentController.add(self, name: "storytellerSelectionCleared")
        userContentController.add(self, name: "storytellerSelectionChanged")
        userContentController.add(self, name: "storytellerInitialLocatorReady")

        applyReadingStyleVars()
    }

    func navigator(_ navigator: ReadiumNavigator.Navigator, presentError error: ReadiumNavigator.NavigatorError) {
        self.onError(["errorDescription": error.localizedDescription as Any])
    }

    func navigator(_ navigator: Navigator, locationDidChange locator: Locator) {
        let navigator = (navigator as! EPUBNavigatorViewController)
        let shouldSkipLocatorEmission = initialLocatorEmissionInProgress

        Task {
            if locator.href != props!.locator?.href || changingResource {
                changingResource = false

                let fragments = BookService.shared.getFragments(for: props!.bookId, locator: locator)

                let jsFragmentsArray = javascriptStringArrayLiteral(fragments.map(\.fragmentId))


                await navigator.evaluateJavaScript("""
                if (globalThis.storyteller && storyteller.observeFragments) {
                    storyteller.observeFragments(\(jsFragmentsArray));
                }
            """)
                applyReadingStyleVars()
                // Only speaks up when a chapter came out broken.
                Task { @MainActor in
                    try? await Task.sleep(nanoseconds: 1_500_000_000)
                    self.emitSpreadHealthReport("chapter-changed")
                }
                // A new chapter comes with an empty overlay, so the focus mark
                // has to be put back if it belongs here - paused or not.
                if let focus = focusLocator, focus.href == locator.href {
                    applyReadaloudDecoration(locator: focus)
                }

                // Turning a chapter is moving away from whatever was being
                // pointed at.
                clearPendingPlay()

                // The scroll bar only ever hears from the page, and a chapter
                // nobody has scrolled yet says nothing: it would go on showing
                // the position - and the thumb height - of the chapter left
                // behind. The page cannot say this itself, since the script
                // also runs in the chapters Readium builds ahead of time, which
                // are not on screen. So the native side, which knows which
                // chapter is being read, says it.
                self.onScrollProgress([
                    "scrollTop": 0,
                    "maxScrollTop": 0,
                    "readableHeight": 1,
                    "user": false,
                    "reset": true
                ])
            }

            guard !shouldSkipLocatorEmission else {
                return
            }

            await self.emitCurrentLocator()
        }
    }

    func navigator(_ navigator: Navigator, shouldNavigateToNoteAt link: ReadiumShared.Link, content: String, referrer: String?) -> Bool {
        onShowFootnote(["content": content])
        return false
    }
}
