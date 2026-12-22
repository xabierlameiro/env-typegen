import { WriteStream } from "node:tty";
import { afterEach, describe, expect, it, vi } from "vitest";
import { error, log, success, warn } from "../../src/utils/logger.js";

describe("logger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("log", () => {
    it("should call console.error with the exact message", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      log("hello world");
      expect(spy).toHaveBeenCalledOnce();
      expect(spy).toHaveBeenCalledWith("hello world");
    });

    it("should pass the message through unchanged", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      log("plain message");
      const calledWith = spy.mock.calls[0]?.[0] as string;
      expect(calledWith).toBe("plain message");
    });
  });

  describe("warn", () => {
    it("should call console.warn with a colored message containing the original text", () => {
      const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
      warn("something degraded");
      expect(spy).toHaveBeenCalledOnce();
      const calledWith = spy.mock.calls[0]?.[0] as string;
      expect(calledWith).toContain("something degraded");
    });

    it("should include the warning symbol ⚠ in the output", () => {
      const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
      warn("disk full");
      const calledWith = spy.mock.calls[0]?.[0] as string;
      expect(calledWith).toContain("⚠");
    });
  });

  describe("error", () => {
    it("should call console.error with a colored message containing the original text", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      error("fatal failure");
      expect(spy).toHaveBeenCalledOnce();
      const calledWith = spy.mock.calls[0]?.[0] as string;
      expect(calledWith).toContain("fatal failure");
    });

    it("should include the error symbol ✖ in the output", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      error("connection refused");
      const calledWith = spy.mock.calls[0]?.[0] as string;
      expect(calledWith).toContain("✖");
    });
  });

  describe("success", () => {
    it("should call console.error with a colored message containing the original text", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      success("build finished");
      expect(spy).toHaveBeenCalledOnce();
      const calledWith = spy.mock.calls[0]?.[0] as string;
      expect(calledWith).toContain("build finished");
    });

    it("should include the success symbol ✔ in the output", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      success("all tests passed");
      const calledWith = spy.mock.calls[0]?.[0] as string;
      expect(calledWith).toContain("✔");
    });
  });

  it("should only use colors in a terminal without NO_COLOR", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NO_COLOR", undefined);
    vi.stubEnv("FORCE_COLOR", undefined);
    vi.stubEnv("NODE_DISABLE_COLORS", undefined);
    vi.stubEnv("TERM", "xterm-256color");
    const { isTTY, getColorDepth } = process.stderr;
    process.stderr.getColorDepth = WriteStream.prototype.getColorDepth;
    try {
      process.stderr.isTTY = false;
      error("x");
      process.stderr.isTTY = true;
      error("x");
      vi.stubEnv("NO_COLOR", "1");
      error("x");
    } finally {
      Object.assign(process.stderr, { isTTY, getColorDepth });
      vi.unstubAllEnvs();
    }
    expect(spy.mock.calls.flat()).toEqual(["✖ x", "\u001B[31m✖ x\u001B[39m", "✖ x"]);
  });
});
