import {describe, expect, it} from "vitest";
import {nodes, view} from "./artifact";

describe("Vault query surfaces", () => {
  it("exposes search, sort, filter and readable result rows through the bounded query", () => {
    const searchView = view("search");
    const searchNodes = nodes(searchView.root);
    expect(searchNodes.map(node => node.type)).toEqual(expect.arrayContaining(["search", "sort", "filter", "recordList"]));
    for (const type of ["search", "sort", "filter", "recordList"]) {
      expect(searchNodes.find(node => node.type === type)?.binding).toBe("searchResults");
    }
    const results = searchView.bindings?.find(binding => binding.id === "searchResults") as
      {source?: string; query?: {searchParam?: string; sortParam?: string; filterParam?: string; limit?: number}} | undefined;
    expect(results?.source).toBe("record.query");
    expect(results?.query).toMatchObject({searchParam: "q", sortParam: "sort", filterParam: "filter"});
    expect(results?.query?.limit).toBeLessThanOrEqual(100);
    expect(searchNodes.some(node => node.valuePath === "plainTextProjection")).toBe(true);
  });

  it("shows folder, word count, and reading time on each search result", () => {
    const searchNodes = nodes(view("search").root);
    for (const valuePath of ["metadata.folderName", "metadata.wordCount", "metadata.readingTimeMinutes"]) {
      const metadata = searchNodes.find(node => node.type === "metadata" && node.valuePath === valuePath);
      expect(metadata, valuePath).toBeDefined();
      expect(metadata?.binding).toBe("searchResults");
    }
  });

  it("keeps folder, tag, saved-search, and collection queries bounded", () => {
    for (const id of ["folder", "tag", "savedSearches", "pinned", "recent", "favourites", "archived", "trash"]) {
      expect(view(id).bindings?.some(binding => binding.source === "record.query")).toBe(true);
    }
  });

  it("filters tag notes using the canonical tag ID membership binding", () => {
    expect(view("tag").bindings?.find(binding => binding.id === "notes")?.query).toMatchObject({membership: {field: "tagIds", param: "tagId"}});
  });
});
