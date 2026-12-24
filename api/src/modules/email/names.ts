import { orgLabel, orgOf } from "./domains.js";

export type Known = {
  name: string;
  claims: string[];
  at: string[];
  stems?: string[];
  regional?: string;
  ordinary?: true;
  soft?: true;
};

const words = (list: string) => list.split(" ");
const lloyds = words("lloydsbank.com lloydsbank.co.uk lloydsbanking.com lloydsbankinggroup.com lloydstsb.co.uk halifax.co.uk bankofscotland.co.uk mbna.co.uk scottishwidows.co.uk blackhorse.co.uk");
const natwest = words("natwest.com natwest.co.uk natwestgroup.com natwestinternational.com rbs.co.uk rbs.com ulsterbank.co.uk ulsterbank.com ulsterbank.ie coutts.com");
const hsbc = words("hsbc.co.uk hsbc.com hsbcnet.com hsbcgroup.com firstdirect.com firstdirect.co.uk .hsbc");
const barclays = words("barclays.co.uk barclays.com barclaycard.co.uk barclaycard.com barclayscorporate.com barclaysus.com barclayspartnerfinance.com .barclays .barclaycard");
const government = words("gov.uk gov.scot gov.wales llyw.cymru gov.im parliament.uk govdelivery.com");
const meta = words("facebookmail.com facebook.com fb.com meta.com metamail.com instagram.com whatsapp.com oculus.com");
const post = words("royalmail.com royalmail.co.uk royalmailgroup.com parcelforce.com parcelforce.co.uk parcelforce.net");
const microsoft = words("microsoft.com microsoftonline.com microsoftsupport.com microsoftstoreemail.com microsoft365.com office.com office365.com office365support.com windows.com windowsupdate.com xbox.com onedrive.com sharepointonline.com sharepoint.com azure.com skype.com visualstudio.com bing.com .microsoft .xbox .azure .office .windows .skype");
const google = words("google.com google.co.uk youtube.com withgoogle.com googlemail.com nest.com android.com blogger.com firebase.com googlepayments.com google.dev .google .youtube .android");
const amazon = words("amazon.co.uk amazon.com amazon.jobs amazon.science aboutamazon.co.uk aboutamazon.com primevideo.com amazonbusiness.com amazonses.com red-robot.net .amazon");
const apple = words("apple.com itunes.com icloud.com apple.news .apple");
const paypal = words("paypal.com paypal.co.uk paypal.me .paypal");

export const known: readonly Known[] = [
  { name: "HSBC", claims: ["hsbc"], at: hsbc, stems: ["hsbc"], regional: "hsbc" },
  { name: "first direct", claims: ["first direct", "firstdirect"], at: hsbc, stems: ["firstdirect"], ordinary: true },
  { name: "Barclays", claims: ["barclays", "barclaycard"], at: barclays, stems: ["barclays", "barclaycard"] },
  { name: "Lloyds Bank", claims: ["lloyds bank", "lloydsbank", "lloyds tsb", "lloyds banking", "lloyds"], at: [...lloyds, "lloyds.com"], stems: ["lloydsbank", "lloydstsb"] },
  { name: "Halifax", claims: ["halifax bank", "halifax online banking", "halifax"], at: lloyds, stems: ["halifax"], ordinary: true },
  { name: "Bank of Scotland", claims: ["bank of scotland"], at: [...lloyds, ...natwest], stems: ["bankofscotland"] },
  { name: "NatWest", claims: ["natwest", "nat west"], at: natwest, stems: ["natwest"] },
  { name: "RBS", claims: ["royal bank of scotland", "rbs"], at: natwest, stems: ["royalbankofscotland"], ordinary: true },
  { name: "Santander", claims: ["santander"], at: words("santander.co.uk santander.com santanderconsumer.co.uk santanderconsumerfinance.co.uk cahoot.com .santander"), stems: ["santander"], regional: "santander" },
  { name: "Nationwide", claims: ["nationwide building society", "nationwide bank", "nationwide"], at: words("nationwide.co.uk nationwidebuildingsociety-email.co.uk nationwide-intermediary.co.uk nationwide-jobs.co.uk nationwide.com virginmoney.com"), stems: ["nationwide", "nationwidebuildingsociety"], ordinary: true },
  { name: "TSB", claims: ["tsb"], at: words("tsb.co.uk tsbbank.co.nz tsb.co.nz"), stems: ["tsbbank"] },
  { name: "The Co-operative Bank", claims: ["co operative bank", "cooperative bank", "coop bank", "co op bank"], at: words("co-operativebank.co.uk co-operativebank.com cooperativebank.co.uk smile.co.uk"), stems: ["cooperativebank"] },
  { name: "Virgin Money", claims: ["virgin money"], at: words("virginmoney.com virginmoney.co.uk virginmoneygiving.com nationwide.co.uk"), stems: ["virginmoney"] },
  { name: "Monzo", claims: ["monzo"], at: words("monzo.com monzo.me monzomail.com"), stems: ["monzo"] },
  { name: "Starling Bank", claims: ["starling bank", "starlingbank"], at: words("starlingbank.com starlingbank.co.uk"), stems: ["starlingbank"] },
  { name: "Revolut", claims: ["revolut"], at: words("revolut.com revolut.me"), stems: ["revolut"] },
  { name: "Tesco Bank", claims: ["tesco bank"], at: words("tescobank.com tescobank.co.uk tesco.com tescoinsurance.com barclays.co.uk"), stems: ["tescobank"] },
  { name: "Bank of Ireland", claims: ["bank of ireland"], at: words("bankofireland.com bankofirelanduk.com boi.com"), stems: ["bankofireland"] },
  { name: "American Express", claims: ["american express", "amex"], at: words("americanexpress.com americanexpress.co.uk aexp.com amex.com amexnetwork.com amextravel.com .americanexpress"), stems: ["americanexpress"], soft: true },
  { name: "Klarna", claims: ["klarna"], at: words("klarna.com klarna.co.uk"), stems: ["klarna"], soft: true },
  { name: "PayPal", claims: ["paypal", "pay pal"], at: paypal, stems: ["paypal"], regional: "paypal" },
  { name: "HMRC", claims: ["hmrc", "hm revenue", "hm revenue and customs", "hm revenue customs", "her majesty s revenue", "his majesty s revenue", "revenue and customs", "revenue customs"], at: government, stems: ["hmrc"] },
  { name: "GOV.UK", claims: ["gov uk", "govuk", "uk government", "hm government"], at: government, stems: ["govuk"] },
  { name: "DVLA", claims: ["dvla", "driver and vehicle licensing", "driver vehicle licensing"], at: government, stems: ["dvla"] },
  { name: "DVSA", claims: ["dvsa"], at: government, stems: ["dvsa"] },
  { name: "the DWP", claims: ["dwp", "department for work and pensions"], at: government },
  { name: "HM Courts", claims: ["hmcts", "hm courts"], at: government, stems: ["hmcts"] },
  { name: "HM Passport Office", claims: ["hm passport office", "passport office"], at: government },
  { name: "Companies House", claims: ["companies house"], at: government, stems: ["companieshouse"] },
  { name: "HM Land Registry", claims: ["hm land registry", "land registry"], at: government },
  { name: "TV Licensing", claims: ["tv licensing", "tv licence", "tv license", "tvlicensing", "tvlicence"], at: words("tvlicensing.co.uk paypoint.com bbc.co.uk"), stems: ["tvlicensing", "tvlicence", "tvlicense"] },
  { name: "the NHS", claims: ["nhs"], at: [...government, ...words("nhs.uk nhs.net nhs.scot nhs.wales wales.nhs.uk accurx.com accurx.nhs.uk mygp.com")], soft: true },
  { name: "Royal Mail", claims: ["royal mail", "royalmail"], at: post, stems: ["royalmail"] },
  { name: "Parcelforce", claims: ["parcelforce", "parcel force"], at: post, stems: ["parcelforce"] },
  { name: "the Post Office", claims: ["post office", "postoffice"], at: [...words("postoffice.co.uk postoffice.com postofficeinsurance.co.uk"), ...post], stems: ["postoffice"], ordinary: true },
  { name: "DPD", claims: ["dpd", "dpd local", "dpdlocal"], at: words("dpd.co.uk dpdlocal.co.uk dpdgroup.co.uk dpd.com dpdgroup.com dpduk.co.uk geopost.com"), stems: ["dpd", "dpdlocal"], regional: "dpd" },
  { name: "Evri", claims: ["evri", "myhermes", "hermes parcelnet", "hermes parcel", "hermes parcels", "hermes delivery"], at: words("evri.com myhermes.co.uk hermes-europe.co.uk hermesworld.com"), stems: ["evri", "myhermes"] },
  { name: "Yodel", claims: ["yodel"], at: words("yodel.co.uk yodeldirect.co.uk inpost.co.uk"), stems: ["yodel"], ordinary: true, soft: true },
  { name: "DHL", claims: ["dhl", "dhl express", "dhl parcel"], at: words("dhl.com dhl.co.uk dhlparcel.co.uk dhlecommerce.co.uk dhl-news.com .dhl"), stems: ["dhl"], regional: "dhl", soft: true },
  { name: "FedEx", claims: ["fedex"], at: words("fedex.com .fedex"), stems: ["fedex"], soft: true },
  { name: "UPS", claims: ["ups", "united parcel service"], at: words("ups.com ups.co.uk"), ordinary: true, soft: true },
  { name: "InPost", claims: ["inpost"], at: words("inpost.co.uk inpost.pl inpost.eu"), stems: ["inpost"], soft: true },
  { name: "Amazon", claims: ["amazon", "amazon prime", "amazon co uk"], at: amazon, stems: ["amazon", "amazonprime"], regional: "amazon" },
  { name: "eBay", claims: ["ebay"], at: words("ebay.co.uk ebay.com ebaystatic.com"), stems: ["ebay"], regional: "ebay" },
  { name: "Apple", claims: ["apple"], at: apple, stems: ["apple"], ordinary: true },
  { name: "Apple", claims: ["apple id", "icloud", "itunes", "itunes store", "app store", "apple pay"], at: apple, stems: ["appleid", "icloud", "itunes"] },
  { name: "Microsoft", claims: ["microsoft", "office 365", "microsoft 365", "office365", "onedrive"], at: microsoft, stems: ["microsoft", "office365", "microsoft365", "onedrive"] },
  { name: "Google", claims: ["google", "gmail", "youtube"], at: google, stems: ["google", "gmail", "youtube"], regional: "google" },
  { name: "Netflix", claims: ["netflix"], at: words("netflix.com netflix.net netflix.shop"), stems: ["netflix"] },
  { name: "Spotify", claims: ["spotify"], at: words("spotify.com spotifyforartists.com spotifyforcreators.com"), stems: ["spotify"] },
  { name: "Disney+", claims: ["disney plus", "disney", "disneyplus"], at: words("disneyplus.com disney.co.uk disney.com go.com disneyonline.com disneystore.co.uk disneylandparis.com"), stems: ["disneyplus"], soft: true, ordinary: true },
  { name: "Facebook", claims: ["facebook", "meta for business", "meta business"], at: meta, stems: ["facebook"] },
  { name: "Instagram", claims: ["instagram"], at: meta, stems: ["instagram"] },
  { name: "WhatsApp", claims: ["whatsapp"], at: meta, stems: ["whatsapp"] },
  { name: "LinkedIn", claims: ["linkedin"], at: words("linkedin.com"), stems: ["linkedin"], soft: true },
  { name: "Coinbase", claims: ["coinbase"], at: words("coinbase.com cb.me"), stems: ["coinbase"], soft: true },
  { name: "Norton", claims: ["norton", "norton antivirus", "norton lifelock"], at: words("norton.com nortonlifelock.com gendigital.com symantec.com"), soft: true, ordinary: true },
  { name: "McAfee", claims: ["mcafee"], at: words("mcafee.com"), stems: ["mcafee"], soft: true },
  { name: "Dropbox", claims: ["dropbox"], at: words("dropbox.com dropboxmail.com dropboxsign.com hellosign.com"), stems: ["dropbox"], soft: true },
  { name: "DocuSign", claims: ["docusign"], at: words("docusign.net docusign.com"), stems: ["docusign"] },
  { name: "British Gas", claims: ["british gas"], at: words("britishgas.co.uk britishgasbusiness.co.uk centrica.com hive.co.uk"), stems: ["britishgas"], soft: true },
  { name: "Octopus Energy", claims: ["octopus energy"], at: words("octopus.energy octoenergy.com"), stems: ["octopusenergy"], soft: true },
  { name: "EDF", claims: ["edf", "edf energy"], at: words("edfenergy.com edf.com edfgroup.com edf.fr"), stems: ["edfenergy"], soft: true },
  { name: "E.ON", claims: ["e on", "eon", "e on next", "eon next", "eon energy"], at: words("eonnext.com eonenergy.com eon.com eon-uk.com .eon"), stems: ["eonnext", "eonenergy"], soft: true },
  { name: "OVO Energy", claims: ["ovo", "ovo energy"], at: words("ovoenergy.com ovo.com sse.co.uk"), stems: ["ovoenergy"], soft: true },
  { name: "ScottishPower", claims: ["scottishpower", "scottish power"], at: words("scottishpower.com scottishpower.co.uk iberdrola.com spenergynetworks.co.uk"), stems: ["scottishpower"], soft: true },
  { name: "SSE", claims: ["sse", "sse energy"], at: words("sse.co.uk sse.com ssen.co.uk ovoenergy.com ovo.com"), soft: true },
  { name: "Utility Warehouse", claims: ["utility warehouse"], at: words("uw.co.uk utilitywarehouse.co.uk"), stems: ["utilitywarehouse"], soft: true },
  { name: "Yorkshire Water", claims: ["yorkshire water"], at: words("yorkshirewater.com yorkshirewater.co.uk kelda.co.uk keldagroup.com"), stems: ["yorkshirewater"], soft: true },
  { name: "Thames Water", claims: ["thames water"], at: words("thameswater.co.uk"), stems: ["thameswater"], soft: true },
  { name: "Severn Trent", claims: ["severn trent", "severn trent water"], at: words("severntrent.co.uk stwater.co.uk hdcymru.co.uk"), stems: ["severntrent"], soft: true },
  { name: "United Utilities", claims: ["united utilities"], at: words("unitedutilities.com uuplc.co.uk"), stems: ["unitedutilities"], soft: true },
  { name: "Anglian Water", claims: ["anglian water"], at: words("anglianwater.co.uk"), stems: ["anglianwater"], soft: true },
  { name: "Southern Water", claims: ["southern water"], at: words("southernwater.co.uk"), stems: ["southernwater"], soft: true },
  { name: "Northumbrian Water", claims: ["northumbrian water"], at: words("nwl.co.uk nwg.co.uk"), stems: ["northumbrianwater"], soft: true },
  { name: "South West Water", claims: ["south west water"], at: words("southwestwater.co.uk pennon-group.co.uk"), stems: ["southwestwater"], soft: true },
  { name: "Wessex Water", claims: ["wessex water"], at: words("wessexwater.co.uk"), stems: ["wessexwater"], soft: true },
  { name: "BT", claims: ["bt", "bt group", "bt broadband"], at: words("bt.com btplc.com bt.co.uk ee.co.uk openreach.co.uk"), soft: true },
  { name: "EE", claims: ["ee"], at: words("ee.co.uk bt.com"), soft: true },
  { name: "O2", claims: ["o2"], at: words("o2.co.uk o2.com virginmediao2.co.uk telefonica.com"), soft: true },
  { name: "Virgin Media", claims: ["virgin media"], at: words("virginmedia.com virginmedia.co.uk virginmediao2.co.uk"), stems: ["virginmedia"], soft: true },
  { name: "Sky", claims: ["sky", "sky uk", "sky tv", "sky broadband", "sky mobile"], at: words("sky.com sky.uk sky.co.uk skymobile.com .sky"), soft: true, ordinary: true },
  { name: "Vodafone", claims: ["vodafone"], at: words("vodafone.co.uk vodafone.com .vodafone"), stems: ["vodafone"], regional: "vodafone", soft: true },
  { name: "Three", claims: ["three", "three mobile", "three uk"], at: words("three.co.uk three.com 3.co.uk"), soft: true, ordinary: true },
  { name: "TalkTalk", claims: ["talktalk", "talk talk"], at: words("talktalk.co.uk talktalkgroup.com talktalkbusiness.co.uk"), stems: ["talktalk"], soft: true },
  { name: "Plusnet", claims: ["plusnet"], at: words("plus.net plusnet.com plusnet.co.uk"), stems: ["plusnet"], soft: true },
  { name: "giffgaff", claims: ["giffgaff"], at: words("giffgaff.com giffgaff.co.uk"), stems: ["giffgaff"], soft: true },
];

export const freeMail: ReadonlySet<string> = new Set(words("gmail.com googlemail.com outlook.com outlook.co.uk hotmail.com hotmail.co.uk hotmail.fr hotmail.it hotmail.de live.com live.co.uk msn.com yahoo.com yahoo.co.uk yahoo.fr yahoo.de yahoo.co.in ymail.com rocketmail.com icloud.com me.com mac.com aol.com aol.co.uk btinternet.com btopenworld.com talktalk.net ntlworld.com blueyonder.co.uk tiscali.co.uk virgin.net proton.me protonmail.com pm.me gmx.com gmx.co.uk gmx.net gmx.de mail.com email.com zoho.com zohomail.com zohomail.eu fastmail.com fastmail.fm hey.com tutanota.com tuta.com tuta.io yandex.com yandex.ru mail.ru inbox.ru bk.ru list.ru qq.com 163.com 126.com sina.com web.de t-online.de libero.it orange.fr wanadoo.fr laposte.net duck.com naver.com rediffmail.com"));

export const riskyEndings: ReadonlySet<string> = new Set(words("top xyz icu click link live online site website shop store info biz cc tk ml ga cf gq pw ru cn su cam rest buzz monster quest sbs cfd bond lol support help delivery services space fun work vip win loan mom zip mov co cm ws to me tv io in one today world digital agency center email network systems solutions express parts ltd pro cyou autos boats beauty hair makeup skin homes yachts motorcycles"));

export const senders: ReadonlySet<string> = new Set(words("list-manage.com mailchimp.com mailchimpapp.com mcsv.net rsgsv.net mcusercontent.com chimpstatic.com mandrillapp.com sendgrid.net sendgrid.com mailgun.org mailgun.com mailgun.net hubspot.com hubspotemail.net hubspotlinks.com hubspotlinksfree.com hs-sites.com hs-sites-eu1.com hubspotpagebuilder.com hubspotstarter.net exacttarget.com exct.net sfmc-content.com salesforce.com force.com pardot.com marketo.com mktoresp.com mkt-us.com klaviyo.com klclick.com klclick1.com klclick2.com klclick3.com klaviyomail.com kmail-lists.com braze.com appboy.com iterable.com customer.io customeriomail.com createsend.com cmail1.com cmail2.com cmail19.com cmail20.com campaignmonitor.com constantcontact.com rs6.net dotdigital.com dotdigital-pages.com dotmailer.com trackedlink.net emlfiles.com emlfiles4.com emarsys.net emarsys.com sendinblue.com brevo.com sendibm1.com sendibm3.com sendibt2.com sendibt3.com mailerlite.com mlsend.com mlsend2.com ml.mailersend.com mailersend.com mailjet.com mjt.lu sparkpostmail.com spgo.io sparkpost.com awstrack.me amazonses.com pstmrk.it postmarkapp.com activecampaign.com activehosted.com acemlna.com acemlnb.com acemlnc.com emltrk.com convertkit.com convertkit-mail.com convertkit-mail2.com convertkit-mail3.com kit.com substack.com beehiiv.com medium.com ghost.io responsys.net rsys2.com rsys5.com silverpop.com mkt41.net pages03.net pages05.net listrak.com cheetahmail.com cheetahdigital.com adobe-campaign.com omniture.com omeda.com moosend.com getresponse.com aweber.com clicks.aweber.com ontraport.com infusionsoft.com keap-link.com zendesk.com freshdesk.com freshemail.io intercom.io intercom-mail.com intercom-clicks.com intercom-links.com helpscout.net gorgias.com ometria.com ometria.email bronto.com cordial.io sailthru.com vero.co getvero.com drip.com getdrip.com omnisend.com omnisendlink.com shopifyemail.com mybigcommerce.com wixemails.com squarespace-mail.com sq-mail.com eventbrite.com eventbrite.co.uk eventbritemail.com safelinks.protection.outlook.com protection.outlook.com urldefense.com urldefense.proofpoint.com mimecast.com mimecastprotect.com cloudmark.com barracudanetworks.com linkprotect.cudasvc.com trk.klclick.com everestengagement.com returnpath.net validity.com litmus.com litmuseltrk.com movableink.com liveclicker.net adj.st app.link branch.io onelink.me bnc.lt page.link smart.link go.link google.com doubleclick.net googleadservices.com linksynergy.com awin1.com awin.com dpbolvw.net jdoqocy.com kqzyfj.com tkqlhce.com anrdoezrs.net prf.hn pxf.io sjv.io shareasale.com skimresources.com viglink.com redirectingat.com go2cloud.org tradedoubler.com webgains.com partnerize.com"));

export const shorteners: ReadonlySet<string> = new Set(words("bit.ly tinyurl.com goo.gl t.co ow.ly is.gd v.gd buff.ly rebrand.ly cutt.ly shorturl.at t.ly rb.gy lnkd.in s.id tiny.cc shorte.st bl.ink linktr.ee qrco.de"));

export const helpers: ReadonlySet<string> = new Set(words("myworkday.com workday.com greenhouse-mail.io greenhouse.io lever.co hire.lever.co smartrecruiters.com icims.com taleo.net successfactors.com successfactors.eu workablemail.com workable.com bamboohr.com teamtailor-mail.com pinpointhq.com feefo.com trustpilot.com trustpilotmail.com reviews.co.uk reviews.io yotpo.com qualtrics.com qualtrics-survey.com medallia.com surveymonkey.com surveymonkeyuser.com typeform.com ipsos.com ipsos-mori.com yougov.com kantar.com docusign.net adobesign.com echosign.com eventbrite.com eventbrite.co.uk zoom.us calendly.com calendlymail.com"));

export const billers: ReadonlySet<string> = new Set(words("xero.com intuit.com quickbooks.com sage.com sageone.com stripe.com gocardless.com freeagent.com freeagentcentral.com squareup.com square.com messaging.squareup.com paypal.com paypal.co.uk zoho.com zohobooks.com freshbooks.com waveapps.com invoice2go.com sumup.com zettle.com tide.co clearbooks.co.uk kashflow.com quickfile.co.uk bill.com wise.com shopify.com shopifyemail.com etsy.com ebay.co.uk ebay.com amazon.co.uk airbnb.com booking.com justgiving.com gofundme.com"));

export const bigSites: ReadonlySet<string> = new Set(words("facebook.com instagram.com youtube.com youtu.be twitter.com x.com linkedin.com tiktok.com google.com goo.gl maps.app.goo.gl apple.com play.google.com eventbrite.co.uk eventbrite.com wikipedia.org whatsapp.com zoom.us teams.microsoft.com office.com sharepoint.com dropbox.com vimeo.com pinterest.co.uk pinterest.com spotify.com trustpilot.com tripadvisor.co.uk justgiving.com github.com"));

const homeEndings = /^(?:de|fr|it|es|nl|ie|be|se|pl|ca|at|ch|pt|no|dk|fi|cz|hu|ro|gr|sk|si|lt|lv|ee|lu|bg|hr|ae|sg|hk|com\.(?:au|be|hk|sg|my|mx|br|tr|eg|mt|cy|ph|tw|vn)|co\.(?:jp|in|nz|za|uk|kr|id|th|il))$/;

const owners = new Map<string, Known[]>();
for (const one of known) for (const place of one.at) owners.set(place, [...(owners.get(place) ?? []), one]);
const regions = new Map(known.flatMap((one) => (one.regional === undefined ? [] : [[one.regional, one] as const])));

export function ownersOf(host: string): Known[] {
  const parts = host.split(".");
  const found = new Set<Known>(owners.get(`.${parts[parts.length - 1]}`) ?? []);
  for (let i = 0; i < parts.length - 1; i += 1) for (const one of owners.get(parts.slice(i).join(".")) ?? []) found.add(one);
  const regional = regions.get(orgLabel(host));
  if (regional !== undefined && homeEndings.test(orgOf(host).slice(orgLabel(host).length + 1))) found.add(regional);
  return [...found];
}

export function belongsTo(host: string, one: Known): boolean {
  return ownersOf(host).includes(one);
}

export const places: readonly { place: string; one: Known }[] = known.flatMap((one) => one.at.filter((place) => !place.startsWith(".") && place.length > 5).map((place) => ({ place, one })));
