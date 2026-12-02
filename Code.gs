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
    // ACTION 1: SECURE CURATOR LOGIN & DATA FETCHING
    // --------------------------------------------------------------------------
    if (action === "curatorLogin") {
      var curatorEmail = (payload.email || "").trim().toLowerCase();
      var curatorPhone = (payload.phone || "").trim().replace(/\D/g, ''); // strip non-digits
      
      // Server-side credential check
      if (curatorEmail !== "curator@rivaniart.com" || (curatorPhone !== "9820009498" && curatorPhone.lastIndexOf("9820009498") !== (curatorPhone.length - 10))) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "auth_failed",
          message: "Invalid curator credentials."
        })).setMimeType(ContentService.MimeType.JSON);
      }

      // Fetch All Submissions from Google Sheet
      var SPREADSHEET_ID = "1nM5k1CrdcSxh27CP-Qf8RxtqY-JfW2s7ReSGBK_CckY";
      var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
      var sheet = ss.getSheetByName("Enrollments") || ss.getSheets()[0];
      var data = sheet.getDataRange().getValues();

      var submissions = [];
      if (data.length > 1) {
        var headers = data[0];
        for (var r = 1; r < data.length; r++) {
          var row = data[r];
          if (!row[1]) continue; // Skip empty ref ID

          var folderCell = row[19] || "";
          var folderUrlMatch = (typeof folderCell === 'string') ? folderCell.match(/href="([^"]+)"/i) : null;
          var driveFolderUrl = folderUrlMatch ? folderUrlMatch[1] : (typeof folderCell === 'string' && folderCell.indexOf('http') === 0 ? folderCell : "#");

          submissions.push({
            rowIndex: r + 1,
            timestamp: row[0],
            refId: row[1],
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
            curatorNotes: row[22] || ""
          });
        }
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        role: "curator",
        submissions: submissions
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // --------------------------------------------------------------------------
    // ACTION 2: UPDATE CURATOR REVIEW STATUS & NOTES
    // --------------------------------------------------------------------------
    if (action === "updateCuratorReview") {
      var curatorEmail = (payload.email || "").trim().toLowerCase();
      var curatorPhone = (payload.phone || "").trim().replace(/\s+/g, '');
      if (curatorEmail !== "curator@rivaniart.com" || curatorPhone !== "9820009498") {
        return ContentService.createTextOutput(JSON.stringify({ status: "auth_failed" })).setMimeType(ContentService.MimeType.JSON);
      }

      var SPREADSHEET_ID = "1nM5k1CrdcSxh27CP-Qf8RxtqY-JfW2s7ReSGBK_CckY";
      var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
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
    // ACTION 2B: SAVE INCOMPLETE LEAD (EMAIL + PHONE)
    // --------------------------------------------------------------------------
    if (action === "saveLead") {
      var leadEmail = (payload.email || "").trim().toLowerCase();
      var leadPhone = (payload.phone || "").trim();
      if (!leadEmail && !leadPhone) {
        return ContentService.createTextOutput(JSON.stringify({ status: "ignored" })).setMimeType(ContentService.MimeType.JSON);
      }
      var SPREADSHEET_ID = "1nM5k1CrdcSxh27CP-Qf8RxtqY-JfW2s7ReSGBK_CckY";
      var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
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
    var dateOnly = Utilities.formatDate(now, tz, "yyyy-MM-dd");
    var timeOnly = Utilities.formatDate(now, tz, "HH-mm-ss");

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

      artworkSummaryList.push(artNum + '. "' + title + '" (' + year + ') - ' + medium + ', ' + size + price);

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
    var SPREADSHEET_ID = "1nM5k1CrdcSxh27CP-Qf8RxtqY-JfW2s7ReSGBK_CckY";
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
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
