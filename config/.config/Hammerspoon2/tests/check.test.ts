import { expect, test } from "bun:test"
import { isArrayOf, isNumber, isOneOf, isOptional, isRecordOf, isShape, isString } from "../src/lib/check.ts"

const isClip = isShape({ type: isOneOf("text", "image"), text: isString, width: isOptional(isNumber) })

test("accepts a saved object, with or without its optional parts, and with parts it doesn't know", () => {
  expect(isClip({ type: "text", text: "a" })).toBe(true)
  expect(isClip({ type: "image", text: "a", width: 5, added: "later" })).toBe(true)
})

test("rejects missing, wrong and unknown values", () => {
  const wrong = [
    null,
    undefined,
    "text",
    [],
    {},
    { type: "text" },
    { type: "video", text: "a" },
    { type: "text", text: "a", width: "5" },
  ]
  expect(wrong.filter(isClip)).toStrictEqual([])
})

test("checks every entry of lists and records", () => {
  expect(isArrayOf(isString)(["a", "b"])).toBe(true)
  expect(isArrayOf(isString)(["a", 1])).toBe(false)
  expect(isRecordOf(isNumber)({ a: 1 })).toBe(true)
  expect(isRecordOf(isNumber)({ a: 1, b: null })).toBe(false)
  expect(isRecordOf(isNumber)([1])).toBe(false)
})
