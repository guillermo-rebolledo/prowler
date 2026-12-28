import { expect, test } from "@playwright/test";
import { configuredEmployerBoards } from "../lib/employer-boards";

test("optional board settings validate independently", () => {
  expect(configuredEmployerBoards("lever", undefined)).toEqual({ boards: [] });
  expect(configuredEmployerBoards("lever", "{")).toMatchObject({
    boards: [],
    warning: expect.stringContaining("LEVER_BOARDS"),
  });
  expect(configuredEmployerBoards("ashby", '{"../acme":"Acme"}')).toMatchObject({
    boards: [],
    warning: expect.stringContaining("ASHBY_BOARDS"),
  });
  expect(configuredEmployerBoards("lever", '{"eu/acme":" Acme "}')).toEqual({
    boards: [{ source: "lever", boardToken: "eu/acme", companyName: "Acme", label: "Lever" }],
  });
});
