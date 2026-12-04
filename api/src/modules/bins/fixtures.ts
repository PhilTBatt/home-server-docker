import type { BinsSettings } from "./settings.js";

export const sampleSettings: BinsSettings = { premisesUrl: "https://opendata.leeds.gov.uk/downloads/bins/dm_premises.csv", jobsUrl: "https://opendata.leeds.gov.uk/downloads/bins/dm_jobs.csv", house: "12", street: "Example Street", postcode: "ZZ99ZZ", evening: 18 * 60 };

export const samplePremises = [
  "PremisesID,Address1,Address2,Street,Locality,Town,Postcode",
  "0000101, ,10,EXAMPLE STREET,MADEUPTON,LEEDS,ZZ9 9ZZ",
  "0000102, ,12,EXAMPLE STREET,MADEUPTON,LEEDS,ZZ9 9ZZ",
  "0000103,FLAT 1,12,OTHER ROAD,MADEUPTON,LEEDS,ZZ9 9ZY",
  "0000104, ,12,EXAMPLE STREET,ELSEWHERE,LEEDS,ZZ9 9ZX",
  '0000105,"ROSE COTTAGE, THE GREEN",,EXAMPLE STREET,MADEUPTON,LEEDS,ZZ9 9ZZ',
].join("\r\n");

export const sampleJobs = [
  "PremisesID,Type,CollectionDate",
  "101,BLACK,08/12/26",
  "102,BLACK,24/11/26",
  "102,GREEN,08/12/26",
  "102,BLACK,08/12/26",
  "102,BLACK,08/12/26",
  "102,BROWN,15/12/26",
  "102,FOOD,15/12/26",
  "1020,GREEN,09/12/26",
  "102,BLACK,22/12/26",
].join("\r\n");
