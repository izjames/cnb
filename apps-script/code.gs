const FOLDER_ID = "17MQkWf91PXWPISEFc0amjXCKYKhP4jJ6";

// Health check for the Apps Script web app.
function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ status: "ok" }))
    .setMimeType(ContentService.MimeType.JSON);
}

// Handles cross-origin POST uploads from external apps (like localhost:5173)
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const result = saveFile(
      data.fileData || data.base64Data,
      data.fileName || data.councilName || "Unknown",
      data.fileType || data.mimeType || "image/png"
    );
    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// Saves the PNG using the filename supplied by the app.
function saveFile(base64Data, requestedFileName, mimeType) {
  try {
    if (typeof base64Data !== "string" || !base64Data) {
      throw new Error("Missing image data.");
    }

    const safeMimeType = mimeType || "image/png";
    if (safeMimeType !== "image/png") {
      throw new Error("Only PNG images are supported.");
    }

    const folder = DriveApp.getFolderById(FOLDER_ID);

    // Strip data URL prefix if present (e.g., "data:image/png;base64,")
    const cleanBase64 = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
    const safeFileName = String(requestedFileName || "Unknown").trim()
      .replace(/[\/\\:*?"<>|]/g, "_");
    const finalFileName = /\.png$/i.test(safeFileName)
      ? safeFileName
      : "RCY CYA - " + safeFileName + ".png";

    const decodedData = Utilities.base64Decode(cleanBase64);
    const blob = Utilities.newBlob(decodedData, safeMimeType, finalFileName);
    const file = folder.createFile(blob);

    return { success: true, url: file.getUrl(), fileName: finalFileName };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}