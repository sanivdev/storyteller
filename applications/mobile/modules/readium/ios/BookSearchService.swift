//
//  BookSearchService.swift
//  Full-text search over an opened publication, exposed to JS as a cursor.
//
//  Readium's search iterator yields one resource (chapter) per `next()` call, so
//  the JS side can render matches as they come in instead of waiting for the
//  whole book to be scanned.
//

import Foundation
import ReadiumShared

enum BookSearchError: Error {
    case unknownSearch(String)
}

actor BookSearchService {
    static let shared = BookSearchService()

    private var iterators: [String: SearchIterator] = [:]
    private var lastId = 0

    /// Starts a search and returns the id used to pull its results.
    func start(bookId: String, query: String) async throws -> String {
        guard let publication = BookService.shared.getPublication(for: bookId) else {
            throw BookServiceError.unopenedPublication(bookId)
        }

        switch await publication.search(query: query) {
        case .success(let iterator):
            lastId += 1
            let searchId = "\(bookId)-\(lastId)"
            iterators[searchId] = iterator
            return searchId
        case .failure(let error):
            throw error
        }
    }

    /// Returns the matches found in the next resource, or nil once the whole
    /// publication has been scanned.
    func next(searchId: String) async throws -> [Locator]? {
        guard let iterator = iterators[searchId] else {
            throw BookSearchError.unknownSearch(searchId)
        }

        switch await iterator.next() {
        case .success(let collection):
            guard let collection = collection else {
                close(searchId: searchId)
                return nil
            }
            return collection.locators
        case .failure(let error):
            close(searchId: searchId)
            throw error
        }
    }

    func close(searchId: String) {
        iterators.removeValue(forKey: searchId)
    }
}
