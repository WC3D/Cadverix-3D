import { expect, it } from "vitest";
import { searchCommands } from "@/lib/commandSearch";
it("prioritizes usable selection tools only when browsing, preserving recent order within ties", () => {
  const commands = [
    { id: "recent", label: "Mirror", group: "Modify" },
    { id: "locked", label: "Chamfer", group: "Modify", enabled: false },
    { id: "align", label: "Align", group: "Modify", suggested: true },
    { id: "group", label: "Group", group: "Combine", suggested: true },
  ];
  expect(searchCommands(commands, " ").map(c => c.id)).toEqual(["align", "group", "recent", "locked"]);
  expect(searchCommands(commands, "modify").map(c => c.id)).toEqual(["recent", "align", "locked"]);
});
it("finds labels, groups and synonyms, ranking usable direct matches first", () => {
  const commands = [{ id: "a", label: "Fillet", group: "Modify", keywords: "round edges" }, { id: "b", label: "Fillet", group: "Modify", enabled: false }, { id: "c", label: "Round box", group: "Shapes" }];
  expect(searchCommands(commands, "round edges").map((entry) => entry.id)).toEqual(["a"]);
  expect(searchCommands(commands, "FILLET").map((entry) => entry.id)).toEqual(["a", "b"]);
  expect(searchCommands(commands, "unknown")).toEqual([]);
});
