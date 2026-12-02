"use strict";

const { LayoutError, limits } = require("./layouts.cjs");

const identity = [1, 0, 0, 1, 0, 0];
// PDF.js's pinned constructPath operands use DrawOPS, distinct from page OPS.
const draw = { move: 0, line: 1, cubic: 2, quadratic: 3, close: 4 };
const near = (a, b) => Math.abs(a - b) <= 0.001;

function product(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]
  ];
}

function drawingGeometry(data, fill, stroke, matrix, height, add) {
  if (!data?.length || ![...matrix].every(Number.isFinite) || !near(matrix[1], 0) || !near(matrix[2], 0)) return;
  let points = [], curved = false, closed = false;
  function flush() {
    if (fill && !curved) {
      const corners = points.length === 5 && near(points[0][0], points[4][0]) && near(points[0][1], points[4][1])
        ? points.slice(0, 4) : points;
      if (corners.length === 4) {
        const x = corners.map(point => point[0]), y = corners.map(point => point[1]);
        const left = Math.min(...x), right = Math.max(...x), top = Math.min(...y), bottom = Math.max(...y);
        const axisAligned = corners.every(([sx, sy], i) => {
          const [ex, ey] = corners[(i + 1) % 4];
          return near(sx, ex) !== near(sy, ey);
        });
        if (axisAligned && x.every(value => near(value, left) || near(value, right))
          && y.every(value => near(value, top) || near(value, bottom))
          && right > left && bottom > top && new Set(corners.map(point => point.join(","))).size === 4) {
          add({ left, right, top, bottom, fill: true });
        }
      }
    }
    if (stroke && !curved && points.length > 1) {
      const adjacent = closed ? [...points, points[0]] : points;
      for (let i = 1; i < adjacent.length; i++) {
        const [x1, y1] = adjacent[i - 1], [x2, y2] = adjacent[i];
        if (near(x1, x2) !== near(y1, y2)) add({
          left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2), fill: false
        });
      }
    }
    points = [];
    curved = closed = false;
  }
  for (let index = 0; index < data.length;) {
    const op = data[index++];
    if (op === draw.move || op === draw.line) {
      if (op === draw.move) flush();
      const x = data[index++] * matrix[0] + matrix[4];
      const y = height - (data[index++] * matrix[3] + matrix[5]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      points.push([x, y]);
    } else if (op === draw.cubic || op === draw.quadratic) {
      curved = true;
      index += op === draw.cubic ? 6 : 4;
    } else if (op === draw.close) closed = true;
    else return;
  }
  flush();
}

function pagePaths(operators, ops, height) {
  const paths = [], stack = [];
  let matrix = identity;
  function add(path) {
    if (paths.length >= limits.paths) throw new LayoutError("PDF drawing geometry exceeds the local limit.");
    paths.push(path);
  }
  const fills = new Set([ops.fill, ops.eoFill, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke]);
  const strokes = new Set([ops.stroke, ops.closeStroke, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke]);
  for (const [index, op] of operators.fnArray.entries()) {
    const args = operators.argsArray[index];
    if (op === ops.save || op === ops.paintFormXObjectBegin) {
      stack.push(matrix);
      if (op === ops.paintFormXObjectBegin && args?.[0]) matrix = product(matrix, args[0]);
    } else if (op === ops.restore || op === ops.paintFormXObjectEnd) matrix = stack.pop() || identity;
    else if (op === ops.transform) matrix = product(matrix, args);
    else if (op === ops.constructPath && args?.[1]?.[0]) {
      const [paint, data] = args;
      if (fills.has(paint) || strokes.has(paint)) drawingGeometry(data[0], fills.has(paint), strokes.has(paint), matrix, height, add);
    }
  }
  return paths;
}

module.exports = { pagePaths };
