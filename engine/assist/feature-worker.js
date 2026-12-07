"use strict";
importScripts("media-metrics.js");

const distance = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / 2;
const clamp = value => Math.min(1, Math.max(0, value));
const entropy = values => clamp(-values.reduce((sum, value) => sum + (value ? value * Math.log2(value) : 0), 0) / Math.log2(values.length));

function visual(pixels, width, reference) {
  const color = Array(64).fill(0), hue = Array(12).fill(0);
  const count = pixels.length / 4, light = new Float32Array(count), height = count / width;
  const cells = Array(16).fill(0), cellCount = Array(16).fill(0);
  let saturation = 0, brightness = 0, squares = 0, edges = 0, gradients = 0, pairs = 0;
  for (let i = 0; i < count; i++) {
    const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2];
    const max = Math.max(r, g, b), delta = max - Math.min(r, g, b);
    color[(r >> 6) * 16 + (g >> 6) * 4 + (b >> 6)]++;
    if (delta) {
      const sector = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
      hue[Math.floor(((sector + 6) % 6) * 2)]++;
    }
    saturation += max ? delta / max : 0;
    const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    light[i] = luma;
    const cell = Math.floor(Math.floor(i / width) * 4 / height) * 4 + Math.floor((i % width) * 4 / width);
    cells[cell] += luma;
    cellCount[cell]++;
    brightness += luma;
    squares += luma * luma;
    for (const neighbor of [i % width ? i - 1 : -1, i - width]) {
      if (neighbor < 0) continue;
      const difference = Math.abs(luma - light[neighbor]);
      pairs++;
      gradients += difference;
      if (difference >= 0.15) edges++;
    }
  }
  const colors = color.map(n => n / count);
  return {
    colorVariety: color.filter(Boolean).length / color.length,
    colorComplexity: entropy(colors),
    saturation: saturation / count,
    brightness: brightness / count,
    contrast: clamp(2 * Math.sqrt(Math.max(0, squares / count - (brightness / count) ** 2))),
    edgeDensity: edges / pairs,
    sharpness: gradients / pairs,
    change: reference ? analysisDifference(reference, pixels) : null,
    colorChange: null,
    brightnessChange: null,
    colorRarity: null,
    colors,
    layout: cells.map((sum, i) => sum / cellCount[i]),
    hue: hue.map(n => n / count),
  };
}

function audio(channels, rate, times, ends) {
  const base = analysisBins(channels, rate);
  const bins = base.bins;
  const frequencies = [125, 250, 500, 1000, 2000, 4000, 7000];
  const spectrum = times.map((time, index) => {
    const stop = Math.min(channels[0].length, Math.ceil(ends[index] * rate));
    const start = Math.floor(time * rate);
    const count = Math.min(2048, stop - start);
    if (count < 32) return null;
    const power = frequencies.map(hz => {
      const coefficient = 2 * Math.cos(2 * Math.PI * hz / rate);
      let total = 0;
      for (const channel of channels) {
        let last = 0, previous = 0;
        for (let i = 0; i < count; i++) {
          const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (count - 1));
          const value = channel[start + i] * window + coefficient * last - previous;
          previous = last;
          last = value;
        }
        total += Math.max(0, last * last + previous * previous - coefficient * last * previous);
      }
      return total;
    });
    const sum = power.reduce((a, b) => a + b, 0);
    return sum > 1e-12 ? power.map(value => value / sum) : null;
  });
  const spectra = spectrum.filter(Boolean);
  const mean = frequencies.map((_, j) => spectra.reduce((sum, row) => sum + row[j], 0) / spectra.length);
  const features = times.map((time, i) => {
    let sum = 0, peak = 0, length = 0;
    for (let j = Math.floor(time / base.windowSeconds); j < bins.length && bins[j].start < ends[i]; j++) {
      const bin = bins[j], overlap = Math.min(bin.end, ends[i]) - Math.max(time, bin.start);
      if (overlap <= 0) continue;
      sum += bin.rms ** 2 * overlap;
      peak = Math.max(peak, bin.peak);
      length += overlap;
    }
    if (!length) return null;
    const rms = clamp(Math.sqrt(sum / length)), bands = spectrum[i];
    const previous = spectrum[i - 1];
    let stereoDifference = null;
    const start = Math.floor(time * rate), stop = Math.min(channels[0].length, Math.ceil(ends[i] * rate));
    if (channels.length > 1 && stop > start) {
      let energy = 0;
      for (let j = start; j < stop; j++) energy += ((channels[0][j] - channels[1][j]) / 2) ** 2;
      stereoDifference = clamp(Math.sqrt(energy / (stop - start)));
    }
    return { rms, peak: clamp(peak), silence: rms < 0.01 ? 1 : 0,
      spectrum: bands, frequencyComplexity: bands ? entropy(bands) : null,
      spectrumChange: bands && previous ? distance(bands, previous) : null,
      rarity: bands ? distance(bands, mean) : null, stereoDifference, volumeChange: null };
  });
  features.forEach((row, i) => {
    if (row && features[i - 1]) row.volumeChange = Math.abs(row.rms - features[i - 1].rms);
  });
  return features;
}

self.onmessage = ({ data }) => {
  try {
    const { kind, pixels, width, reference, channels, rate, times, ends, frames } = data;
    if (kind === "visual") self.postMessage({ value: visual(pixels, width, reference) });
    if (kind === "audio") self.postMessage({ value: audio(channels, rate, times, ends) });
    if (kind === "rarity") {
      const mean = frames[0].map((_, i) => frames.reduce((sum, frame) => sum + frame[i], 0) / frames.length);
      self.postMessage({ value: frames.map((frame, i) => ({ rarity: distance(frame, mean), change: i ? distance(frame, frames[i - 1]) : null })) });
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
