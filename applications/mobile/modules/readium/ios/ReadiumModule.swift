import ExpoModulesCore
import ReadiumShared
import ReadiumNavigator

public class ReadiumModule: Module {
    public func definition() -> ModuleDefinition {
        OnCreate {
            Task { @AudiobookPlayerActor in
                await AudiobookPlayerActor.shared.observeClipChanged(self.onClipChanged(overlayPar:locator:))
                await AudiobookPlayerActor.shared.observeTrackChanged(self.onTrackChanged(track:position:index:))
                await AudiobookPlayerActor.shared.observeIsPlayingChanged(self.onIsPlayingChanged(isPlaying:))
                await AudiobookPlayerActor.shared.observePositionChanged(self.onPositionChanged(position:))
                await AudiobookPlayerActor.shared.observeSleepTimerExpired(self.onSleepTimerExpired(deadline:))
            }
        }

        Name("Readium")

        Events("clipChanged", "isPlayingChanged", "positionChanged", "sleepTimerExpired", "trackChanged")

        AsyncFunction("getIsPlaying") {
            return await AudiobookPlayerActor.shared.getIsPlaying()
        }

        AsyncFunction("getCurrentClip") {
            return await AudiobookPlayerActor.shared.getCurrentClipWithLocator()
        }

        AsyncFunction("loadTracks") { (tracksJson: [[String:Any?]]) in
            let tracks = tracksJson.map { Track.fromJson(json: $0) }
            return try? await AudiobookPlayerActor.shared.loadTracks(tracks: tracks)
        }

        AsyncFunction("getPosition") {
            return await AudiobookPlayerActor.shared.getPosition()
        }

        AsyncFunction("getCurrentTrack") {
            return await AudiobookPlayerActor.shared.getCurrentTrack()?.toJson()
        }

        AsyncFunction("getCurrentTrackIndex") {
            return await AudiobookPlayerActor.shared.getCurrentTrackIndex()
        }

        AsyncFunction("getTracks") {
            return await AudiobookPlayerActor.shared.getTracks().map { $0.toJson() }
        }

        AsyncFunction("play") { (automaticRewind: Bool?) in
            await AudiobookPlayerActor.shared.play(automaticRewind: automaticRewind ?? true)
        }

        AsyncFunction("pause") {
            await AudiobookPlayerActor.shared.pause()
        }

        AsyncFunction("setSleepTimer") { (deadline: Double?) in
            await AudiobookPlayerActor.shared.setSleepTimer(deadline: deadline)
        }

        AsyncFunction("unload") {
            await AudiobookPlayerActor.shared.unload()
        }

        AsyncFunction("skip") { (position: Double) in
            await AudiobookPlayerActor.shared.skip(to: position)
        }

        AsyncFunction("seekTo") { (relativeUri: String, position: Double, skipEmit: Bool?) in
            await AudiobookPlayerActor.shared.seekTo(relativeUri: relativeUri, position: position, skipEmit: skipEmit ?? false)
        }

        AsyncFunction("seekBy") { (amount: Double) in
            await AudiobookPlayerActor.shared.seekBy(amount: amount, bounded: false)
        }

        AsyncFunction("next") {
            await AudiobookPlayerActor.shared.next()
        }

        AsyncFunction("prev") {
            await AudiobookPlayerActor.shared.prev()
        }

        AsyncFunction("setRate") { (rate: Double) in
            await AudiobookPlayerActor.shared.setRate(rate: rate)
        }

        AsyncFunction("setSkipIntervals") { (forward: Double, backward: Double) in
            AudiobookPlayerActor.setSkipIntervals(forward: forward, backward: backward)
        }

        AsyncFunction("setAutomaticRewind") { (config: [String:Any]) in
            await AudiobookPlayerActor.shared.setAutomaticRewind(
                enabled: config["enabled"] as! Bool,
                afterInterruption: config["afterInterruption"] as! Double,
                afterBreak: config["afterBreak"] as! Double
            )
        }

        AsyncFunction("extractArchive") { (archiveUrl: URL, extractedUrl: URL) in
            try BookService.shared.extractArchive(archiveUrl: archiveUrl, extractedUrl: extractedUrl)
        }

        AsyncFunction("openPublication") { (bookId: String, publicationUri: URL, clipsJson: [[String:Any]]?) async throws -> String in
            let clips = try clipsJson?.map(OverlayPar.fromJson(_:))
            let pub = try await BookService.shared.openPublication(for: bookId, at: FileURL(url: publicationUri)!, clips: clips)
            return pub.jsonManifest ?? "{}"
        }

        AsyncFunction("getOverlayClips") { (bookId: String) in
            return BookService.shared.getOverlayClips(for: bookId).map { $0.toJson() }
        }

        AsyncFunction("buildAudiobookManifest") { (bookId: String) async throws -> [String:Any] in
            if #available(iOS 16.0, *) {
                return try await BookService.shared.buildAudiobookManifest(for: bookId).json
            } else {
                return [:]
            }
        }

        AsyncFunction("getResource") { (bookId: String, linkJson: [String : Any]) async throws -> String in
            let link = try Link(json: linkJson)
            let resource = try BookService.shared.getResource(for: bookId, link: link)
            if link.mediaType?.isBitmap ?? false {
                let data = try await resource.read().get()
                return data.base64EncodedString()
            }
            return try await resource.readAsString().get()
        }

        AsyncFunction("getPositions") { (bookId: String) async throws -> [[String : Any]] in
            let positions = try await BookService.shared.getPositions(for: bookId)
            return positions.map { $0.json }
        }

        AsyncFunction("getClip") { (bookId: String, locatorJson: [String : Any]) -> [String : Any]? in
            guard let locator = try Locator(json: locatorJson),
                  let clip = BookService.shared.getClip(for: bookId, locator: locator) else {
                return nil
            }

            return clip.toJson()
        }

        AsyncFunction("getFragment") { (bookId: String, clipUrlString: String, position: Double) async throws -> [String : Any]? in
            guard let clipUrl = URL(string: clipUrlString),
                  let fragment = BookService.shared.getFragment(for: bookId, clipUrl: clipUrl, position: position) else {
                return nil
            }
            guard let locator = try? await BookService.shared.getLocatorFor(bookId: bookId, href: fragment.textResource, fragment: fragment.fragmentId) else {
                return nil
            }
            return [
                "href": locator.href,
                "fragment": fragment.fragmentId,
                "locator": locator.json
            ]
        }

        AsyncFunction("getPreviousFragment") { (bookId: String, locatorJson: [String : Any]) async throws-> [String : Any]? in
            guard let locator = try Locator(json: locatorJson),
                  let previous = BookService.shared.getFragment(for: bookId, before: locator) else {
                return nil
            }
            guard let locator = try? await BookService.shared.getLocatorFor(bookId: bookId, href: previous.textResource, fragment: previous.fragmentId) else {
                return nil
            }

            return [
                "href": locator.href,
                "fragment": previous.fragmentId,
                "locator": locator.json
            ]
        }

        AsyncFunction("getNextFragment") { (bookId: String, locatorJson: [String : Any]) async throws-> [String : Any]? in
            guard let locator = try Locator(json: locatorJson),
                  let next = BookService.shared.getFragment(for: bookId, after: locator) else {
                return nil
            }
            guard let locator = try? await BookService.shared.getLocatorFor(bookId: bookId, href: next.textResource, fragment: next.fragmentId) else {
                return nil
            }

            return [
                "href": locator.href,
                "fragment": next.fragmentId,
                "locator": locator.json
            ]
        }

        AsyncFunction("startBookSearch") { (bookId: String, query: String) async throws -> String in
            return try await BookSearchService.shared.start(bookId: bookId, query: query)
        }

        AsyncFunction("nextBookSearchResults") { (searchId: String) async throws -> [String : Any] in
            guard let locators = try await BookSearchService.shared.next(searchId: searchId) else {
                return ["done": true, "results": []]
            }
            return ["done": false, "results": locators.map { $0.json }]
        }

        AsyncFunction("closeBookSearch") { (searchId: String) async in
            await BookSearchService.shared.close(searchId: searchId)
        }

        AsyncFunction("locateLink") { (bookId: String, linkJson: [String : Any]) async throws-> [String : Any]? in
            let link = try Link(json: linkJson)
            let locator = await BookService.shared.locateLink(for: bookId, link: link)
            return locator?.json
        }

        View(EPUBView.self) {
            Events("onLocatorChange", "onMiddleTouch", "onSelection", "onDoubleTouch", "onSentenceTap", "onError", "onHighlightTap", "onShowFootnote", "onScroll", "onScrollProgress", "onDebug")

            /// The reader asking to be taken somewhere - a chapter from the
            /// table of contents, a search result. It outranks the cooldown
            /// that keeps the narration from moving the page under them, and
            /// then starts a fresh one: the chapter they picked is theirs, the
            /// same way a chapter they scrolled to is.
            AsyncFunction("noteReaderNavigationRequest") { (view: EPUBView, href: String) in
                view.noteReaderNavigationRequest(href: href)
            }

            /// The reader dragging the chapter scroll bar's thumb, as a
            /// proportion of the chapter.
            AsyncFunction("setChapterProgression") { (view: EPUBView, progression: Double) in
                await view.setChapterProgression(progression)
            }

            AsyncFunction("goForward") { (view: EPUBView) in
                await view.navigator?.goForward(options: .animated)
            }

            AsyncFunction("goBackward") { (view: EPUBView) in
                await view.navigator?.goBackward(options: .animated)
            }

            AsyncFunction("getPreviewPassage") { (view: EPUBView) -> String? in
                return await view.getPreviewPassage()
            }

            AsyncFunction("getFragmentPageProportion") { (view: EPUBView, fragmentId: String) -> [String: Any]? in
                return await view.getFragmentPageProportion(fragmentId: fragmentId)
            }

            AsyncFunction("getHighlightGeometry") { (view: EPUBView) -> String? in
                return await view.getHighlightGeometry()
            }

            AsyncFunction("buildHighlightLocator") { (view: EPUBView, start: Int, end: Int) -> [String: Any]? in
                return await view.buildHighlightLocator(start: start, end: end)
            }

            AsyncFunction("scrollHighlightIntoView") { (view: EPUBView, id: String) -> Bool in
                return await view.scrollHighlightIntoView(id: id)
            }

            AsyncFunction("showSearchResult") { (view: EPUBView, locatorJson: [String : Any]) in
                guard let locator = try? Locator(json: locatorJson) else { return }
                view.showSearchResult(locator: locator)
            }

            AsyncFunction("scrollSearchResultIntoView") { (view: EPUBView) -> Bool in
                return await view.scrollSearchResultIntoView()
            }

            AsyncFunction("getExactPosition") { (view: EPUBView) -> String? in
                return await view.getExactPosition()
            }

            AsyncFunction("restoreExactPosition") { (view: EPUBView, positionJson: String) -> Bool in
                return await view.restoreExactPosition(positionJson: positionJson)
            }

            AsyncFunction("clearTextSelection") { (view: EPUBView) in
                view.clearTextSelection()
            }

            /// Takes back the "play from here" offer - the mark and, with the
            /// event it sends, the button.
            AsyncFunction("clearPendingPlay") { (view: EPUBView) in
                view.clearPendingPlay()
            }

            Prop("bookUuid") { (view: EPUBView, prop: String) in
                view.pendingProps.bookId = prop
            }

            Prop("locator") { (view: EPUBView, prop: [String : Any]) in
                guard let locator = try? Locator(json: prop) else {
                    return
                }

                view.pendingProps.locator = locator
            }

            Prop("isPlaying") { (view: EPUBView, prop: Bool?) in
                let isPlaying = prop ?? false
                view.pendingProps.isPlaying = isPlaying
            }

            Prop("highlights") { (view: EPUBView, prop: [[String: Any]]) in
                let highlights = prop.compactMap { (highlightDict: [String: Any]) -> Highlight? in
                    guard let id = highlightDict["uuid"] as? String else {
                        return nil
                    }
                    guard let color = highlightDict["color"] as? String else {
                        return nil
                    }
                    guard let locatorDict = highlightDict["locator"] as? [String: Any] else {
                        return nil
                    }
                    guard let locator = try? Locator(json: locatorDict) else {
                        return nil
                    }
                    let mappedColor = switch color {
                        case "yellow": UIColor.yellow
                        case "red": UIColor.red
                        case "blue": UIColor.blue
                        case "green": UIColor.green
                        case "magenta": UIColor.magenta
                        default: UIColor.yellow
                    }
                    return Highlight(id: id, color: mappedColor, locator: locator)
                }

                view.pendingProps.highlights = highlights
            }

            Prop("colorTheme") { (view: EPUBView, prop: [String: String]) in
                let foregroundHex = prop["foreground"] ?? "#111111"
                let backgroundHex = prop["background"] ?? "#FFFFFF"

                view.pendingProps.background = Color(hex: backgroundHex)
                view.pendingProps.foreground = Color(hex: foregroundHex)
            }

            Prop("readaloudColor") { (view: EPUBView, prop: String) in
                view.pendingProps.readaloudColor = Color(hex: prop)
            }

            Prop("readaloudDecoratorStyle") { (view: EPUBView, prop: String?) in
                view.pendingProps.readaloudDecoratorStyle = prop
            }

            Prop("scrollMode") { (view: EPUBView, prop: Bool?) in
                view.pendingProps.scrollMode = prop ?? false
            }

            Prop("fontScale") { (view: EPUBView, prop: Double) in
                view.pendingProps.fontSize = prop
            }

            Prop("lineHeight") { (view: EPUBView, prop: Double) in
                view.pendingProps.lineHeight = prop
            }

            Prop("paragraphSpacing") { (view: EPUBView, prop: Double) in
                view.pendingProps.paragraphSpacing = prop
            }

            Prop("narrationRecenterDelay") { (view: EPUBView, prop: Double) in
                view.pendingProps.narrationRecenterDelay = prop
            }

            Prop("textAlign") { (view: EPUBView, prop: String) in
                let textAlign = switch prop {
                    case "left": TextAlignment.left
                    default: TextAlignment.justify
                }

                view.pendingProps.textAlign = textAlign
            }

            Prop("hyphenation") { (view: EPUBView, prop: Bool) in
                view.pendingProps.hyphenation = prop
            }

            Prop("paragraphIndent") { (view: EPUBView, prop: Double) in
                view.pendingProps.paragraphIndent = prop
            }

            Prop("customFonts") {(view: EPUBView, prop: [[String : String]]) in
                let customFonts = prop.compactMap { (customFontDict: [String : String]) -> CustomFont? in
                    guard let uri = customFontDict["uri"] else {
                        return nil
                    }
                    guard let name = customFontDict["name"] else {
                        return nil
                    }
                    guard let type = customFontDict["type"] else {
                        return nil
                    }
                    return CustomFont(uri: uri, name: name, type: type)
                }
                view.pendingProps.customFonts = customFonts
            }

            Prop("fontFamily") { (view: EPUBView, prop: String) in
                view.pendingProps.fontFamily = FontFamily(rawValue: prop)
            }

            Prop("pageInsetLeft") { (view: EPUBView, prop: Int?) in
                view.pendingProps.pageInsetLeft = prop
            }

            Prop("pageInsetRight") { (view: EPUBView, prop: Int?) in
                view.pendingProps.pageInsetRight = prop
            }

            Prop("toolbarInset") { (view: EPUBView, prop: Int?) in
                view.pendingProps.toolbarInset = prop
            }

            Prop("pageInsetBottom") { (view: EPUBView, prop: Int?) in
                view.pendingProps.pageInsetBottom = prop
            }

            OnViewDidUpdateProps {(view: EPUBView) in
                view.finalizeProps()
            }
        }
    }

    func onClipChanged(overlayPar: OverlayPar, locator: Locator) {
        sendEvent("clipChanged", [
            "relativeUrl": overlayPar.relativeUrl.absoluteString,
            "fragmentId": overlayPar.fragmentId,
            "start": overlayPar.start,
            "end": overlayPar.end,
            "duration": overlayPar.end - overlayPar.start,
            "locator": locator.json
        ])
    }

    func onIsPlayingChanged(isPlaying: Bool) {
        sendEvent("isPlayingChanged", ["isPlaying": isPlaying])
    }

    func onPositionChanged(position: Double) {
        sendEvent("positionChanged", ["position": position])
    }

    func onSleepTimerExpired(deadline: Double) {
        sendEvent("sleepTimerExpired", ["deadline": deadline])
    }

    func onTrackChanged(track: Track, position: Double, index: Int) {
        sendEvent("trackChanged", ["track": track.toJson(), "position": position, "index": index])
    }

}
