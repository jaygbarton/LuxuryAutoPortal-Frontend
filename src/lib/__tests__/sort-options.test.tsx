import React from "react";
import { expect, it } from "vitest";
import { hasNaturalOrder, sortOptionNodes } from "../sort-options";
it("sorts by vehicle name rather than year without altering saved IDs", () => {
  const nodes = sortOptionNodes(
    <>
      <option value="55">2019 Toyota Sienna</option>
      <option value="88">2026 Audi Q8</option>
      <option value="91">2020 BMW X5</option>
    </>,
  ) as React.ReactElement[];
  expect(nodes.map((node) => node.props.value)).toEqual(["88", "91", "55"]);
});
it("keeps placeholder and driver exceptions before alphabetized employees", () => {
  const nodes = sortOptionNodes([
    <option key="z" value="902">
      Zoe
    </option>,
    <option key="u" value="uber">
      Uber
    </option>,
    <option key="a" value="15">
      Andy
    </option>,
    <option key="n" value="na">
      N/A
    </option>,
    <option key="e" value="">
      Select driver
    </option>,
  ]) as React.ReactElement[];
  expect(nodes.map((node) => node.props.value)).toEqual([
    "",
    "uber",
    "na",
    "15",
    "902",
  ]);
});
it("keeps sizes, months, weekdays and times in the order they were written", () => {
  const values = (nodes: React.ReactNode) => (sortOptionNodes(nodes) as React.ReactElement[]).map((node) => node.props.value);
  expect(values(["XS", "S", "M", "L", "XL", "XXL"].map((size) => <option key={size} value={size}>{size}</option>)))
    .toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
  expect(values([<option key="p" value="">Select month</option>, ...["January", "February", "March", "April"].map((month, i) => <option key={month} value={String(i + 1)}>{month}</option>)]))
    .toEqual(["", "1", "2", "3", "4"]);
  expect(values(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <option key={day} value={day}>{day}</option>)))
    .toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  expect(values(["9:00 AM", "10:00 AM", "1:00 PM"].map((time) => <option key={time} value={time}>{time}</option>)))
    .toEqual(["9:00 AM", "10:00 AM", "1:00 PM"]);
  // A placeholder written last still comes first.
  expect(values([<option key="m" value="M">M</option>, <option key="s" value="S">S</option>, <option key="p" value="">Select size</option>]))
    .toEqual(["", "M", "S"]);
});
it("still alphabetizes everything else, including a list that only partly looks ordered", () => {
  const values = (nodes: React.ReactNode) => (sortOptionNodes(nodes) as React.ReactElement[]).map((node) => node.props.value);
  expect(values(["Yes", "No"].map((answer) => <option key={answer} value={answer}>{answer}</option>))).toEqual(["No", "Yes"]);
  expect(values(["May", "Zoe", "April"].map((name) => <option key={name} value={name}>{name}</option>))).toEqual(["April", "May", "Zoe"]);
  expect(hasNaturalOrder(["M"])).toBe(false);
  expect(hasNaturalOrder(["S", "M", "Large"])).toBe(true);
  expect(hasNaturalOrder(["S", "M", "Tall"])).toBe(false);
});
