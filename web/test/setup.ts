import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => cleanup());

// jsdom doesn't implement element scrolling.
Element.prototype.scrollTo = function scrollTo() {} as typeof Element.prototype.scrollTo;
