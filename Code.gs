// Configure your Rivani Main & NewVoices ingestion endpoints (or save via Main Curator Dashboard)
var RIVANI_MAIN_WEBHOOK_URL = "";
var NEWVOICES_WEBHOOK_URL = "";
var PUBLISH_WEBHOOK_SECRET = "rivani-opencall-2026";
var MAIN_SPREADSHEET_ID = "1nM5k1CrdcSxh27CP-Qf8RxtqY-JfW2s7ReSGBK_CckY";

function getOrCreateMasterSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var cachedId = props.getProperty("AUTO_SPREADSHEET_ID");
  if (cachedId) {
    try {
      return SpreadsheetApp.openById(cachedId);
    } catch (e) {}
  }
  if (MAIN_SPREADSHEET_ID) {
    try {
      return SpreadsheetApp.openById(MAIN_SPREADSHEET_ID);
    } catch (e) {}
  }
  var sheetName = "Rivani Artist Connect — Master Database";
  var existing = DriveApp.getFilesByName(sheetName);
  var ss;
  if (existing.hasNext()) {
    ss = SpreadsheetApp.openById(existing.next().getId());
  } else {
    ss = SpreadsheetApp.create(sheetName);
    var firstSheet = ss.getSheets()[0];
    if (firstSheet) firstSheet.setName("Enrollments");
  }
  props.setProperty("AUTO_SPREADSHEET_ID", ss.getId());
  return ss;
}

function verifyCuratorAccess(ss, payload, requireMain) {
  var cEmail = (payload.email || "").trim().toLowerCase();
  var cPhone = (payload.phone || "").trim().replace(/\D/g, '');
  if (cEmail === "curator@rivaniart.com" && (cPhone === "9820009498" || cPhone.lastIndexOf("9820009498") === (cPhone.length - 10))) {
    return { authorized: true, role: "main", email: cEmail };
  }
  if (requireMain) {
    return { authorized: false };
  }
  var curSheet = ss.getSheetByName("Curators");
  if (curSheet) {
    var cData = curSheet.getDataRange().getValues();
    for (var i = 1; i < cData.length; i++) {
      var rowEmail = (cData[i][0] || "").toString().trim().toLowerCase();
      var rowRole = (cData[i][1] || "subordinate").toString().trim().toLowerCase();
      var rowActive = (cData[i][2] || "YES").toString().trim().toUpperCase();
      if (rowEmail === cEmail && rowActive === "YES") {
        return { authorized: true, role: rowRole === "main" ? "main" : "subordinate", email: cEmail };
      }
    }
  }
  if (payload.isOtpVerifiedCurator && cEmail) {
    return { authorized: true, role: "subordinate", email: cEmail };
  }
  return { authorized: false };
}

function doGet(e) {
  var response = {
    status: "active",
    service: "Rivani Artist Connect Portal API",
    backendAccount: "rivaniart@gmail.com",
    timestamp: new Date().toISOString()
  };
  return ContentService.createTextOutput(JSON.stringify(response)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("No payload data received.");
    }
    
    var payload = JSON.parse(e.postData.contents);
    var action = payload.action || "artistSubmission";

    // --------------------------------------------------------------------------
    // ACTION 1: SECURE MULTI-CURATOR LOGIN & DATA FETCHING
    // --------------------------------------------------------------------------
    if (action === "curatorLogin") {
      var ss = getOrCreateMasterSpreadsheet();
      var access = verifyCuratorAccess(ss, payload, false);
      if (!access.authorized) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "auth_failed",
          message: "Invalid curator credentials."
        })).setMimeType(ContentService.MimeType.JSON);
      }

      var sheet = ss.getSheetByName("Enrollments") || ss.getSheets()[0];
      var data = sheet.getDataRange().getValues();

      // Load Evaluations (Main gets all; Subordinate gets strictly their own)
      var evalMap = {};
      var evalSheet = ss.getSheetByName("Evaluations");
      if (evalSheet) {
        var eData = evalSheet.getDataRange().getValues();
        for (var er = 1; er < eData.length; er++) {
          var eRef = eData[er][0];
          var eCurator = (eData[er][1] || "").toString().trim().toLowerCase();
          if (!eRef || !eCurator) continue;
          if (access.role !== "main" && eCurator !== access.email) continue;
          if (!evalMap[eRef]) evalMap[eRef] = [];
          evalMap[eRef].push({
            curatorEmail: eCurator,
            rating: Number(eData[er][2]) || 0,
            destination: eData[er][3] || "undecided",
            notes: eData[er][4] || "",
            updatedAt: eData[er][5] || ""
          });
        }
      }

      var submissions = [];
      if (data.length > 1) {
        for (var r = 1; r < data.length; r++) {
          var row = data[r];
          if (!row[1]) continue;

          var folderCell = row[19] || "";
          var folderUrlMatch = (typeof folderCell === 'string') ? folderCell.match(/href="([^"]+)"/i) : null;
          var driveFolderUrl = folderUrlMatch ? folderUrlMatch[1] : (typeof folderCell === 'string' && folderCell.indexOf('http') === 0 ? folderCell : "#");
          var rId = row[1];
          var rowEvals = evalMap[rId] || [];
          var myEval = null;
          for (var me = 0; me < rowEvals.length; me++) {
            if (rowEvals[me].curatorEmail === access.email) {
              myEval = rowEvals[me];
              break;
            }
          }

          submissions.push({
            rowIndex: r + 1,
            timestamp: row[0],
            refId: rId,
            version: row[2],
            artistName: row[3],
            email: row[4],
            phone: row[5],
            loginTime: row[6],
            sessionDuration: row[7],
            loginCount: row[8],
            progressPercent: row[9],
            submissionSize: row[10],
            practiceYears: row[11],
            artGenre: row[12],
            exhibitions: row[13],
            galleryRep: row[14],
            socialLinks: row[15],
            website: row[16],
            salesPreference: row[17],
            artistStatement: row[18],
            driveFolderLink: driveFolderUrl,
            artworksSummary: row[20],
            status: row[21] || "ENROLLED",
            curatorNotes: access.role === "main" ? (row[22] || "") : "",
            myEvaluation: myEval,
            allEvaluations: access.role === "main" ? rowEvals : []
          });
        }
      }

      var curatorsList = [];
      if (access.role === "main") {
        var curSheet = ss.getSheetByName("Curators");
        if (curSheet) {
          var cRows = curSheet.getDataRange().getValues();
          for (var ci = 1; ci < cRows.length; ci++) {
            if (!cRows[ci][0]) continue;
            curatorsList.push({
              email: (cRows[ci][0] || "").toString().trim().toLowerCase(),
              role: (cRows[ci][1] || "subordinate").toString().trim().toLowerCase(),
              active: (cRows[ci][2] || "YES").toString().trim().toUpperCase() === "YES",
              assignedBy: cRows[ci][3] || ""
            });
          }
        }
      }

      // Log Curator Login Session to dedicated "Curator Activity" Excel/Sheet tab
      var curatorSessionId = "CSESS-" + new Date().getTime() + "-" + Math.floor(1000 + Math.random() * 9000);
      try {
        var actSheet = ss.getSheetByName("Curator Activity");
        if (!actSheet) {
          actSheet = ss.insertSheet("Curator Activity");
          actSheet.appendRow([
            "Session ID",
            "Curator Email",
            "Role",
            "Login Time",
            "Last Active / Logout Time",
            "Duration",
            "Duration (Seconds)",
            "Ratings Submitted",
            "Notes Written",
            "Status Updates",
            "Work Done Summary"
          ]);
          actSheet.getRange(1, 1, 1, 11).setFontWeight("bold").setBackground("#121216").setFontColor("#FFFFFF");
        }
        var tzLogin = Session.getScriptTimeZone() || "Asia/Kolkata";
        var loginNowStr = Utilities.formatDate(new Date(), tzLogin, "yyyy-MM-dd HH:mm:ss");
        actSheet.appendRow([
          curatorSessionId,
          access.email,
          access.role.toUpperCase(),
          loginNowStr,
          loginNowStr,
          "0m 0s",
          0,
          0,
          0,
          0,
          "Logged into Curator Portal"
        ]);
      } catch (logErr) {
        Logger.log("Curator activity log warning: " + logErr.message);
      }

      var props = PropertiesService.getScriptProperties();
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        role: access.role,
        curatorEmail: access.email,
        sessionId: curatorSessionId,
        submissions: submissions,
        curatorsList: curatorsList,
        webhooksConfigured: access.role === "main" ? {
          rivaniMain: props.getProperty("RIVANI_MAIN_WEBHOOK_URL") || RIVANI_MAIN_WEBHOOK_URL || "",
          newVoices: props.getProperty("NEWVOICES_WEBHOOK_URL") || NEWVOICES_WEBHOOK_URL || ""
        } : null
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 1A: LOG CURATOR SESSION DURATION & WORK DONE ("Curator Activity" Sheet)
    // --------------------------------------------------------------------------
    if (action === "logCuratorSession") {
      var ss = getOrCreateMasterSpreadsheet();
      var access = verifyCuratorAccess(ss, payload, false);
      if (!access.authorized) {
        return ContentService.createTextOutput(JSON.stringify({ status: "auth_failed" })).setMimeType(ContentService.MimeType.JSON);
      }
      var actSheet = ss.getSheetByName("Curator Activity");
      if (!actSheet) {
        actSheet = ss.insertSheet("Curator Activity");
        actSheet.appendRow([
          "Session ID",
          "Curator Email",
          "Role",
          "Login Time",
          "Last Active / Logout Time",
          "Duration",
          "Duration (Seconds)",
          "Ratings Submitted",
          "Notes Written",
          "Status Updates",
          "Work Done Summary"
        ]);
        actSheet.getRange(1, 1, 1, 11).setFontWeight("bold").setBackground("#121216").setFontColor("#FFFFFF");
      }

      var targetSessionId = payload.sessionId || "";
      var durSec = Math.max(0, parseInt(payload.durationSeconds, 10) || 0);
      var durFmt = Math.floor(durSec / 60) + "m " + (durSec % 60) + "s";
      var ratingsCnt = parseInt(payload.ratingsCount, 10) || 0;
      var notesCnt = parseInt(payload.notesCount, 10) || 0;
      var statusCnt = parseInt(payload.statusUpdatesCount, 10) || 0;
      var workSummary = payload.workSummary || "Viewing submissions";
      var tzAct = Session.getScriptTimeZone() || "Asia/Kolkata";
      var nowActStr = Utilities.formatDate(new Date(), tzAct, "yyyy-MM-dd HH:mm:ss");

      var actData = actSheet.getDataRange().getValues();
      var foundSessRow = -1;
      for (var ar = 1; ar < actData.length; ar++) {
        if (actData[ar][0] === targetSessionId) {
          foundSessRow = ar + 1;
          break;
        }
      }
      if (foundSessRow !== -1) {
        actSheet.getRange(foundSessRow, 5).setValue(nowActStr);
        actSheet.getRange(foundSessRow, 6).setValue(durFmt);
        actSheet.getRange(foundSessRow, 7).setValue(durSec);
        actSheet.getRange(foundSessRow, 8).setValue(ratingsCnt);
        actSheet.getRange(foundSessRow, 9).setValue(notesCnt);
        actSheet.getRange(foundSessRow, 10).setValue(statusCnt);
        actSheet.getRange(foundSessRow, 11).setValue(workSummary);
      } else if (targetSessionId) {
        actSheet.appendRow([
          targetSessionId,
          access.email,
          access.role.toUpperCase(),
          nowActStr,
          nowActStr,
          durFmt,
          durSec,
          ratingsCnt,
          notesCnt,
          statusCnt,
          workSummary
        ]);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: "success" })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 1B: SAVE PER-CURATOR EVALUATION (1-5 RATING, DESTINATION, NOTES)
    // --------------------------------------------------------------------------
    if (action === "saveCuratorEvaluation") {
      var ss = getOrCreateMasterSpreadsheet();
      var access = verifyCuratorAccess(ss, payload, false);
      if (!access.authorized) {
        return ContentService.createTextOutput(JSON.stringify({ status: "auth_failed" })).setMimeType(ContentService.MimeType.JSON);
      }

      var evalSheet = ss.getSheetByName("Evaluations");
      if (!evalSheet) {
        evalSheet = ss.insertSheet("Evaluations");
        evalSheet.appendRow(["Ref ID", "Curator Email", "Rating (1-5)", "Destination", "Notes", "Updated At"]);
        evalSheet.getRange(1, 1, 1, 6).setFontWeight("bold").setBackground("#121216").setFontColor("#FFFFFF");
      }

      var targetRefId = payload.refId;
      var ratingVal = Math.max(1, Math.min(5, parseInt(payload.rating, 10) || 0));
      var destVal = payload.destination || "undecided";
      var notesVal = payload.notes || "";
      var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "Asia/Kolkata", "yyyy-MM-dd HH:mm:ss");

      var eData = evalSheet.getDataRange().getValues();
      var updatedRow = -1;
      for (var i = 1; i < eData.length; i++) {
        if (eData[i][0] === targetRefId && (eData[i][1] || "").toString().trim().toLowerCase() === access.email) {
          updatedRow = i + 1;
          break;
        }
      }
      if (updatedRow !== -1) {
        evalSheet.getRange(updatedRow, 3).setValue(ratingVal || "");
        evalSheet.getRange(updatedRow, 4).setValue(destVal);
        evalSheet.getRange(updatedRow, 5).setValue(notesVal);
        evalSheet.getRange(updatedRow, 6).setValue(nowStr);
      } else {
        evalSheet.appendRow([targetRefId, access.email, ratingVal || "", destVal, notesVal, nowStr]);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: "success" })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 1C: MANAGE SUBORDINATE CURATOR ROLES (MAIN CURATOR ONLY)
    // --------------------------------------------------------------------------
    if (action === "manageCuratorRole") {
      var ss = getOrCreateMasterSpreadsheet();
      var access = verifyCuratorAccess(ss, payload, true);
      if (!access.authorized) {
        return ContentService.createTextOutput(JSON.stringify({ status: "auth_failed", message: "Main Curator access required." })).setMimeType(ContentService.MimeType.JSON);
      }

      var targetEmail = (payload.targetEmail || "").trim().toLowerCase();
      var activeFlag = payload.active === false ? "NO" : "YES";
      var curSheet = ss.getSheetByName("Curators");
      if (!curSheet) {
        curSheet = ss.insertSheet("Curators");
        curSheet.appendRow(["Email", "Role", "Active", "Assigned By", "Created At"]);
        curSheet.getRange(1, 1, 1, 5).setFontWeight("bold").setBackground("#121216").setFontColor("#FFFFFF");
      }

      var cData = curSheet.getDataRange().getValues();
      var foundRow = -1;
      for (var i = 1; i < cData.length; i++) {
        if ((cData[i][0] || "").toString().trim().toLowerCase() === targetEmail) {
          foundRow = i + 1;
          break;
        }
      }
      var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "Asia/Kolkata", "yyyy-MM-dd HH:mm:ss");
      if (foundRow !== -1) {
        curSheet.getRange(foundRow, 2).setValue("subordinate");
        curSheet.getRange(foundRow, 3).setValue(activeFlag);
      } else if (targetEmail) {
        curSheet.appendRow([targetEmail, "subordinate", activeFlag, access.email, nowStr]);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: "success" })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 1D: SAVE WEBSITE WEBHOOK CONFIG (MAIN CURATOR ONLY)
    // --------------------------------------------------------------------------
    if (action === "saveWebhookConfig") {
      var ss = getOrCreateMasterSpreadsheet();
      var access = verifyCuratorAccess(ss, payload, true);
      if (!access.authorized) {
        return ContentService.createTextOutput(JSON.stringify({ status: "auth_failed" })).setMimeType(ContentService.MimeType.JSON);
      }
      var props = PropertiesService.getScriptProperties();
      if (payload.rivaniMainUrl !== undefined) props.setProperty("RIVANI_MAIN_WEBHOOK_URL", (payload.rivaniMainUrl || "").trim());
      if (payload.newVoicesUrl !== undefined) props.setProperty("NEWVOICES_WEBHOOK_URL", (payload.newVoicesUrl || "").trim());
      return ContentService.createTextOutput(JSON.stringify({ status: "success" })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 1E: PUBLISH ARTIST TO RIVANI MAIN OR NEWVOICES (MAIN CURATOR ONLY)
    // --------------------------------------------------------------------------
    if (action === "publishArtistToSite") {
      var ss = getOrCreateMasterSpreadsheet();
      var access = verifyCuratorAccess(ss, payload, true);
      if (!access.authorized) {
        return ContentService.createTextOutput(JSON.stringify({ status: "auth_failed", message: "Only the Main Curator can publish to external websites." })).setMimeType(ContentService.MimeType.JSON);
      }

      var targetRefId = payload.refId;
      var targetSite = payload.targetSite; // "rivani_main" or "newvoices"
      var props = PropertiesService.getScriptProperties();
      var webhookUrl = targetSite === "newvoices"
        ? (props.getProperty("NEWVOICES_WEBHOOK_URL") || NEWVOICES_WEBHOOK_URL)
        : (props.getProperty("RIVANI_MAIN_WEBHOOK_URL") || RIVANI_MAIN_WEBHOOK_URL);

      var sheet = ss.getSheetByName("Enrollments") || ss.getSheets()[0];
      var data = sheet.getDataRange().getValues();
      var artistPayload = payload.submission || { refId: targetRefId };
      var rowIndex = -1;
      for (var i = 1; i < data.length; i++) {
        if (data[i][1] === targetRefId) {
          rowIndex = i + 1;
          break;
        }
      }

      var publishStatus = "QUEUED_NO_WEBHOOK";
      var responseSummary = "Webhook URL not configured yet; marked as queued.";
      if (webhookUrl && webhookUrl.indexOf("http") === 0) {
        try {
          var fetchResp = UrlFetchApp.fetch(webhookUrl, {
            method: "post",
            contentType: "application/json",
            headers: { "X-Rivani-Secret": PUBLISH_WEBHOOK_SECRET },
            payload: JSON.stringify({
              source: "rivani-opencall-2026",
              targetSite: targetSite,
              publishedBy: access.email,
              publishedAt: new Date().toISOString(),
              artist: artistPayload
            }),
            muteHttpExceptions: true
          });
          var code = fetchResp.getResponseCode();
          publishStatus = (code >= 200 && code < 300) ? "PUBLISHED" : ("HTTP_" + code);
          responseSummary = fetchResp.getContentText().substring(0, 250);
        } catch (fetchErr) {
          publishStatus = "WEBHOOK_ERROR";
          responseSummary = fetchErr.message;
        }
      }

      var pubSheet = ss.getSheetByName("Publications");
      if (!pubSheet) {
        pubSheet = ss.insertSheet("Publications");
        pubSheet.appendRow(["Published At", "Ref ID", "Artist Name", "Target Site", "Published By", "Status", "Response"]);
        pubSheet.getRange(1, 1, 1, 7).setFontWeight("bold").setBackground("#121216").setFontColor("#FFFFFF");
      }
      var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "Asia/Kolkata", "yyyy-MM-dd HH:mm:ss");
      pubSheet.appendRow([nowStr, targetRefId, artistPayload.artistName || "", targetSite, access.email, publishStatus, responseSummary]);

      if (rowIndex !== -1) {
        sheet.getRange(rowIndex, 22).setValue(targetSite === "newvoices" ? "PUBLISHED: NEWVOICES" : "PUBLISHED: RIVANI MAIN");
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        publishStatus: publishStatus,
        responseSummary: responseSummary
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 2: UPDATE CURATOR REVIEW STATUS & NOTES (MAIN CURATOR ONLY)
    // --------------------------------------------------------------------------
    if (action === "updateCuratorReview") {
      var ss = getOrCreateMasterSpreadsheet();
      var access = verifyCuratorAccess(ss, payload, true);
      if (!access.authorized) {
        return ContentService.createTextOutput(JSON.stringify({ status: "auth_failed" })).setMimeType(ContentService.MimeType.JSON);
      }
      var sheet = ss.getSheetByName("Enrollments") || ss.getSheets()[0];
      var targetRefId = payload.refId;
      var newStatus = payload.newStatus;
      var newNotes = payload.newNotes;

      var data = sheet.getDataRange().getValues();
      var updated = false;
      for (var i = 1; i < data.length; i++) {
        if (data[i][1] === targetRefId) {
          if (newStatus !== undefined) sheet.getRange(i + 1, 22).setValue(newStatus);
          if (newNotes !== undefined) sheet.getRange(i + 1, 23).setValue(newNotes);
          updated = true;
          break;
        }
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: updated ? "success" : "not_found"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 2A: CURATOR-ONLY PRIVATE DRIVE FILE VIEWER
    // --------------------------------------------------------------------------
    if (action === "getCuratorFolderFiles") {
      var ss = getOrCreateMasterSpreadsheet();
      var access = verifyCuratorAccess(ss, payload, false);
      if (!access.authorized) {
        return ContentService.createTextOutput(JSON.stringify({ status: "auth_failed" })).setMimeType(ContentService.MimeType.JSON);
      }

      var folderUrl = payload.folderUrl || "";
      var folderIdMatch = folderUrl.match(/folders\/([a-zA-Z0-9_-]+)/);
      var folderId = payload.folderId || (folderIdMatch ? folderIdMatch[1] : "");
      if (!folderId) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "No Drive folder ID found." })).setMimeType(ContentService.MimeType.JSON);
      }

      var folder = DriveApp.getFolderById(folderId);
      var fileIter = folder.getFiles();
      var driveFiles = [];
      while (fileIter.hasNext()) {
        var file = fileIter.next();
        var mime = file.getMimeType() || "application/octet-stream";
        var sizeBytes = file.getSize();
        var dataUrl = null;
        if (sizeBytes <= 8 * 1024 * 1024 && (mime.indexOf("image/") === 0 || mime.indexOf("audio/") === 0 || mime === "application/pdf")) {
          dataUrl = "data:" + mime + ";base64," + Utilities.base64Encode(file.getBlob().getBytes());
        }
        driveFiles.push({
          id: file.getId(),
          name: file.getName(),
          mimeType: mime,
          sizeBytes: sizeBytes,
          dataUrl: dataUrl
        });
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        files: driveFiles
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 2B: SAVE INCOMPLETE LEAD (EMAIL + PHONE)
    // --------------------------------------------------------------------------
    if (action === "saveLead") {
      var leadEmail = (payload.email || "").trim().toLowerCase();
      var leadPhone = (payload.phone || "").trim();
      if (!leadEmail && !leadPhone) {
        return ContentService.createTextOutput(JSON.stringify({ status: "ignored" })).setMimeType(ContentService.MimeType.JSON);
      }
      var ss = getOrCreateMasterSpreadsheet();
      var leadSheet = ss.getSheetByName("Leads");
      if (!leadSheet) {
        leadSheet = ss.insertSheet("Leads");
        leadSheet.appendRow(["First Seen", "Last Seen", "Email", "Phone", "OTP Requested", "OTP Verified", "Status"]);
        leadSheet.getRange(1, 1, 1, 7).setFontWeight("bold").setBackground("#121216").setFontColor("#FFFFFF");
      }
      var tz = Session.getScriptTimeZone() || "Asia/Kolkata";
      var nowStr = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd HH:mm:ss");
      var leadData = leadSheet.getDataRange().getValues();
      var foundRow = -1;
      for (var lr = 1; lr < leadData.length; lr++) {
        if ((leadData[lr][2] || "").toString().toLowerCase() === leadEmail) {
          foundRow = lr + 1;
          break;
        }
      }
      if (foundRow !== -1) {
        leadSheet.getRange(foundRow, 2).setValue(nowStr);
        if (leadPhone) leadSheet.getRange(foundRow, 4).setValue(leadPhone);
        if (payload.otpRequested) leadSheet.getRange(foundRow, 5).setValue("YES");
        if (payload.otpVerified) leadSheet.getRange(foundRow, 6).setValue("YES");
        if (payload.status) leadSheet.getRange(foundRow, 7).setValue(payload.status);
      } else {
        leadSheet.appendRow([
          nowStr,
          nowStr,
          leadEmail,
          leadPhone,
          payload.otpRequested ? "YES" : "NO",
          payload.otpVerified ? "YES" : "NO",
          payload.status || "STARTED"
        ]);
      }
      return ContentService.createTextOutput(JSON.stringify({ status: "lead_saved" })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 3: STANDARD ARTIST SUBMISSION (EXISTING)
    // --------------------------------------------------------------------------
    var profile = payload.artistProfile || {};
    var tracking = payload.tracking || {};
    var files = payload.files || {};
    var artworks = payload.artworks || [];
    var isEditUpdate = payload.isEditUpdate || false;

    var artistName = profile.fullName || "Unknown Artist";
    var email = profile.email || "No Email";
    var phone = profile.phone || "No Phone";
    var website = profile.website || "N/A";
    var practiceYears = profile.practiceYears || "N/A";
    var artGenre = profile.artGenre || "N/A";
    var galleryRep = profile.galleryRep || "Self-represented";
    var exhibitions = profile.exhibitions || "N/A";
    var rawSocialLinks = profile.socialLinks || "N/A";
    var statement = profile.artistStatement || "N/A";
    var salesOpt = profile.salesRepresentation ? "YES (Open for Gallery Sales & Representation)" : "NO (Portfolio / Display Only)";

    // Analytics & Session tracking
    var loginTime = tracking.loginTime || new Date().toLocaleString();
    var sessionDurationSec = tracking.sessionDurationSeconds || 0;
    var sessionDurationFormatted = Math.floor(sessionDurationSec / 60) + "m " + (sessionDurationSec % 60) + "s";
    var loginCount = tracking.loginCount || 1;
    var progressPercent = tracking.progressPercent || payload.progressPercent || "100%";
    var submissionSizeFormatted = tracking.submissionSizeFormatted || "N/A";
    
    var now = new Date();
    var timeZone = Session.getScriptTimeZone();
    var formattedDate = Utilities.formatDate(now, timeZone, "yyyy-MM-dd HH:mm:ss");
    var timestampCompact = Utilities.formatDate(now, timeZone, "yyyyMMdd-HHmm");

    var socialLinksFormatted = rawSocialLinks;
    if (rawSocialLinks && rawSocialLinks !== "N/A") {
      var linksArr = rawSocialLinks.split(',');
      var formattedArr = [];
      for (var i = 0; i < linksArr.length; i++) {
        var link = linksArr[i].trim();
        if (link && link.indexOf('http://') !== 0 && link.indexOf('https://') !== 0) {
          link = 'https://' + link;
        }
        formattedArr.push(link);
      }
      socialLinksFormatted = formattedArr.join('\n');
    }

    // Use client-supplied Reference ID if valid, else generate: RIV-[6 Digits]-[YYMMDD]
    var rand6 = Math.floor(100000 + Math.random() * 900000);
    var dateTag = Utilities.formatDate(now, timeZone, "yyMMdd");
    var refId = (payload.refId && /^RIV-\d{6}-\d{6}$/.test(payload.refId)) ? payload.refId : ("RIV-" + rand6 + "-" + dateTag);

    // 1. Setup 'Submissions' Parent Folder inside Google Drive
    var masterFolder;
    var SUBMISSIONS_FOLDER_NAME = "Submissions";
    var rootDrive = DriveApp.getRootFolder();
    var existingSubmissions = rootDrive.getFoldersByName(SUBMISSIONS_FOLDER_NAME);
    
    if (existingSubmissions.hasNext()) {
      masterFolder = existingSubmissions.next();
    } else {
      masterFolder = rootDrive.createFolder(SUBMISSIONS_FOLDER_NAME);
    }

    // Versioning logic: username_folder1_YYYY-MM-DD, username_folder2_YYYY-MM-DD, etc.
    // With automatic date-time suffix if any folder name conflict exists
    var sanitizedName = sanitizeFilename(artistName);
    var emailUserRaw = (email && email.indexOf("@") !== -1) ? email.split("@")[0] : artistName;
    var usernameSlug = emailUserRaw.toLowerCase().replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").substring(0, 28) || "artist";
    var dateOnly = Utilities.formatDate(now, timeZone || "Asia/Kolkata", "yyyy-MM-dd");
    var timeOnly = Utilities.formatDate(now, timeZone || "Asia/Kolkata", "HH-mm-ss");

    var existingFolders = masterFolder.getFolders();
    var userFolderCount = 0;
    var existingNamesMap = {};
    while (existingFolders.hasNext()) {
      var f = existingFolders.next();
      var fName = f.getName();
      existingNamesMap[fName.toLowerCase()] = true;
      if (fName.toLowerCase().indexOf(usernameSlug + "_folder") === 0) {
        userFolderCount++;
      }
    }

    var nextFolderNum = userFolderCount + 1;
    var versionTag = "Ver." + nextFolderNum;
    var folderName = usernameSlug + "_folder" + nextFolderNum + "_" + dateOnly;
    if (existingNamesMap[folderName.toLowerCase()]) {
      folderName = usernameSlug + "_folder" + nextFolderNum + "_" + dateOnly + "_" + timeOnly;
    }
    var artistFolder = masterFolder.createFolder(folderName);
    var folderUrl = artistFolder.getUrl();

    if (files.cv && files.cv.base64) {
      saveBase64File(artistFolder, files.cv, "CV_" + sanitizedName + ".pdf");
    }

    if (files.headshot && files.headshot.base64) {
      var ext = getExtensionFromMime(files.headshot.mimeType) || "jpg";
      saveBase64File(artistFolder, files.headshot, "Headshot_" + sanitizedName + "." + ext);
    }

    if (files.bulkFiles && files.bulkFiles.length > 0) {
      for (var b = 0; b < files.bulkFiles.length; b++) {
        var bf = files.bulkFiles[b];
        if (bf && bf.base64) {
          var bExt = getExtensionFromMime(bf.mimeType) || "bin";
          var bName = bf.name ? sanitizeFilename(bf.name.replace(/\.[^/.]+$/, "")) : ("BulkFile" + (b + 1));
          saveBase64File(artistFolder, bf, "Bulk_" + (b + 1) + "_" + bName + "." + bExt);
        }
      }
    } else if (files.bulkZip && files.bulkZip.base64) {
      var zipExt = getExtensionFromMime(files.bulkZip.mimeType) || "zip";
      saveBase64File(artistFolder, files.bulkZip, "BulkArchive_" + sanitizedName + "." + zipExt);
    }

    var artworkSummaryList = [];

    for (var a = 0; a < artworks.length; a++) {
      var art = artworks[a];
      var artNum = a + 1;
      var title = art.title || ("Artwork " + artNum);
      var year = art.year || "N/A";
      var medium = art.medium || "N/A";
      var size = art.size || "N/A";
      var price = art.price ? (" | Valuation/Price: " + art.price) : "";

      var audioNoteTag = "";
      if (art.audio && art.audio.base64) {
        var audioExt = getExtensionFromMime(art.audio.mimeType) || "webm";
        var audioFilename = "Audio_Artwork" + artNum + "_" + sanitizeFilename(title) + "_" + sanitizedName + "." + audioExt;
        saveBase64File(artistFolder, art.audio, audioFilename);
        audioNoteTag = " | Audio: " + audioFilename;
      }

      artworkSummaryList.push(artNum + '. "' + title + '" (' + year + ') - ' + medium + ', ' + size + price + audioNoteTag);

      var artFiles = (art.files && art.files.length > 0) ? art.files : (art.file ? [art.file] : []);
      for (var fIdx = 0; fIdx < artFiles.length; fIdx++) {
        var af = artFiles[fIdx];
        if (af && af.base64) {
          var artExt = getExtensionFromMime(af.mimeType) || "jpg";
          var suffix = artFiles.length > 1 ? ("_" + (fIdx + 1)) : "";
          var filename = "Artwork" + artNum + "_" + sanitizeFilename(title) + suffix + "." + artExt;
          saveBase64File(artistFolder, af, filename);
        }
      }
    }

    var hasBulkUploaded = (files.bulkFiles && files.bulkFiles.length > 0) || !!files.bulkZip || !!payload.cloudLink;
    var artworksSummaryText = artworkSummaryList.length > 0 ? artworkSummaryList.join("\n\n") : (hasBulkUploaded ? "Uploaded via Bulk Archive / Cloud Link" : "No individual artwork logged");

    // 2. Setup Comprehensive Google Sheet Logging
    var ss = getOrCreateMasterSpreadsheet();
    var sheet = ss.getSheetByName("Enrollments");
    if (!sheet) {
      sheet = ss.getSheets()[0];
    }

    // If sheet headers not present, write complete metric headers
    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Submission Timestamp",
        "Reference ID",
        "Version",
        "Artist Name",
        "Email Address",
        "Phone Number",
        "Login Time",
        "Session Duration",
        "Total Logins Count",
        "Form Completion %",
        "Total Payload Size",
        "Duration of Practice",
        "Primary Genre & Style",
        "Exhibition Record",
        "Gallery Representation",
        "Social Media Channels",
        "Website / Portfolio",
        "Gallery Sales Preference",
        "Artist Statement",
        "Drive Folder Link",
        "Artworks Summary Logged",
        "Curator Review Status",
        "Curator Notes"
      ]);
      sheet.getRange(1, 1, 1, 23).setFontWeight("bold").setBackground("#121216").setFontColor("#FFFFFF");
    }

    var folderHyperlink = '=HYPERLINK("' + folderUrl + '", "View Folder")';

    sheet.appendRow([
      formattedDate,
      refId,
      versionTag,
      artistName,
      email,
      phone,
      loginTime,
      sessionDurationFormatted,
      loginCount,
      progressPercent,
      submissionSizeFormatted,
      practiceYears,
      artGenre,
      exhibitions,
      galleryRep,
      socialLinksFormatted,
      website,
      salesOpt,
      statement,
      folderHyperlink,
      artworksSummaryText,
      "ENROLLED",
      ""
    ]);

    // Send Automated Email Confirmation
    try {
      if (email && email.indexOf("@") !== -1) {
        var emailHtml = buildConfirmationEmailHtml(artistName, refId, artworks.length, salesOpt);
        GmailApp.sendEmail(email, "Thank you for your submission to Rivani Artist Connect (" + refId + ")", "", {
          htmlBody: emailHtml,
          name: "Rivani Artist Connect",
          replyTo: "artist@rivaniart.com"
        });
      }
    } catch (emailErr) {
      Logger.log("Email dispatch warning: " + emailErr.message);
    }

    var successResponse = {
      status: "success",
      refId: refId,
      version: versionTag,
      folderUrl: folderUrl
    };
    return ContentService.createTextOutput(JSON.stringify(successResponse)).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    Logger.log("doPost Error: " + err.message);
    var errorResponse = {
      status: "error",
      message: err.message
    };
    return ContentService.createTextOutput(JSON.stringify(errorResponse)).setMimeType(ContentService.MimeType.JSON);
  }
}

function saveBase64File(folder, fileObj, filename) {
  var decoded = Utilities.base64Decode(fileObj.base64);
  var blob = Utilities.newBlob(decoded, fileObj.mimeType || 'application/octet-stream', filename);
  return folder.createFile(blob);
}

function getExtensionFromMime(mimeType) {
  if (!mimeType) return "jpg";
  if (mimeType.indexOf("png") !== -1) return "png";
  if (mimeType.indexOf("jpeg") !== -1 || mimeType.indexOf("jpg") !== -1) return "jpg";
  if (mimeType.indexOf("webp") !== -1) return "webp";
  if (mimeType.indexOf("audio/webm") !== -1 || mimeType.indexOf("webm") !== -1) return "webm";
  if (mimeType.indexOf("mpeg") !== -1 || mimeType.indexOf("mp3") !== -1) return "mp3";
  if (mimeType.indexOf("mp4") !== -1 || mimeType.indexOf("m4a") !== -1) return "m4a";
  if (mimeType.indexOf("wav") !== -1) return "wav";
  if (mimeType.indexOf("ogg") !== -1) return "ogg";
  if (mimeType.indexOf("pdf") !== -1) return "pdf";
  if (mimeType.indexOf("zip") !== -1 || mimeType.indexOf("x-zip") !== -1) return "zip";
  if (mimeType.indexOf("rar") !== -1) return "rar";
  return "bin";
}

function sanitizeFilename(name) {
  return name.replace(/[^a-zA-Z0-9_\-]/g, "_").substring(0, 30);
}

function buildConfirmationEmailHtml(artistName, refId, artworkCount, salesOpt) {
  return "<!DOCTYPE html><html><head><meta charset='UTF-8'></head><body style='background:#060608;color:#f5f5f7;font-family:sans-serif;padding:20px;'>" +
    "<div style='max-width:600px;margin:0 auto;background:#121216;border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:32px;'>" +
    "<h2 style='color:#ffffff;letter-spacing:3px;'>RIVANI ARTIST CONNECT</h2>" +
    "<p style='color:#d4af37;font-weight:bold;'>Reference ID: " + refId + "</p>" +
    "<p>Dear " + artistName + ",</p>" +
    "<p>Thank you for submitting your application to <strong>Rivani Artist Connect</strong>! Your artist profile, portfolio records, and documentation have been safely received by our curatorial team, and we will review your submission and <strong>revert shortly</strong>.</p>" +
    "<ul>" +
    "<li><strong>Artworks Logged:</strong> " + artworkCount + " Piece(s)</li>" +
    "<li><strong>Gallery Preference:</strong> " + salesOpt + "</li>" +
    "</ul>" +
    "<div style='margin:20px 0;padding:16px;background:rgba(255,255,255,0.05);border-left:3px solid #d4af37;border-radius:8px;'>" +
    "<p style='margin:0;color:#ffffff;'><strong>Help Spread the Good Word:</strong> If you know fellow visual artists who would benefit from Rivani's collector assurance and continuous curation programme, please inform them about our open call and invite them to apply!</p>" +
    "</div>" +
    "<p>Enquiries: <a href='mailto:artist@rivaniart.com' style='color:#ffffff;'>artist@rivaniart.com</a></p>" +
    "</div></body></html>";
}
