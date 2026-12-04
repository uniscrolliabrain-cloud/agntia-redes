import {describe,it,expect} from "vitest";
import {prepareEditorialCalendar,describeSocialPublication} from "../src/publication/procedural.js";
const entry={id:"1",accountBindingRef:"a",contentRef:"c",payloadHash:"a".repeat(64),plannedAt:"2026-12-05T10:00:00Z",objectiveRef:"o",assetRefs:[]};
describe("procedural social",()=>{
 it("detects equivalent timezone slots",()=>expect(prepareEditorialCalendar({campaignRef:"c",brandRevisionRef:"b",entries:[entry,{...entry,id:"2",plannedAt:"2026-12-05T11:00:00+01:00"}]}).collisions).toEqual(["2"]));
 it("calendar does not schedule",()=>expect(prepareEditorialCalendar({campaignRef:"c",brandRevisionRef:"b",entries:[entry]}).authorizesScheduling).toBe(false));
 it("requires bound remote evidence",()=>{const x={intentRef:"i",accountBindingRef:"a",payloadHash:entry.payloadHash,state:"PUBLISHED_CONFIRMED"};const e={kind:"remote_publication",ref:"r",intentRef:"i",accountBindingRef:"a",payloadHash:x.payloadHash};expect(describeSocialPublication(x).claim).toBe("unconfirmed");expect(describeSocialPublication({...x,evidence:{...e,kind:"provider_acceptance"}}).claim).toBe("unconfirmed");expect(describeSocialPublication({...x,evidence:e}).claim).toBe("published");});
});
