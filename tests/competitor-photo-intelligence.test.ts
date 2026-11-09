import assert from "node:assert/strict";
import test from "node:test";
import { parseCompetitorPhotoAssessment, validateCompetitorPhotoAssessment } from "../src/application/competitive-intelligence/competitor-photo-intelligence.js";
const valid={roomType:"KITCHEN",scene:"INTERIOR",visualQualityScore:.9,brightnessScore:.8,clutterScore:.2,attractivenessScore:.75,informationScore:.85,hasTextOverlay:false,hasWatermark:false,visualFeedback:"Светлая кухня, детали помещения различимы."};
test("parses a structured visual assessment",()=>assert.deepEqual(parseCompetitorPhotoAssessment(JSON.stringify(valid)),valid));
test("rejects scores outside 0..1",()=>assert.throws(()=>validateCompetitorPhotoAssessment({...valid,visualQualityScore:1.2}),/visualQualityScore/));
test("rejects unknown room labels",()=>assert.throws(()=>validateCompetitorPhotoAssessment({...valid,roomType:"DINING_ROOM"}),/неизвестный тип помещения/));
test("rejects incomplete visual fields",()=>assert.throws(()=>validateCompetitorPhotoAssessment({...valid,hasWatermark:"unknown"}),/визуальные признаки/));
test("rejects malformed JSON",()=>assert.throws(()=>parseCompetitorPhotoAssessment("{broken")));
