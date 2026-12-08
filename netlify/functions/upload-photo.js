const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwAg4kcT2mkb8QR7NoguoH9i0jOOvFSWrg-g_z2mPj19pVuPrO3OSP4yfeuzTX427qcYw/exec'

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { success: false, error: 'Method not allowed.' })
  }

  let data
  try {
    data = JSON.parse(event.body || '')
  } catch {
    return jsonResponse(400, { success: false, error: 'Invalid upload request.' })
  }

  if (
    typeof data.fileData !== 'string'
    || !data.fileData
    || typeof data.councilName !== 'string'
    || !data.councilName
    || data.fileType !== 'image/png'
  ) {
    return jsonResponse(400, { success: false, error: 'A PNG image and council name are required.' })
  }

  try {
    const upstream = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        fileData: data.fileData,
        councilName: data.councilName,
        fileType: data.fileType,
      }),
    })
    const responseText = await upstream.text()
    let result

    try {
      result = JSON.parse(responseText)
    } catch {
      return jsonResponse(502, {
        success: false,
        error: 'Apps Script returned a non-JSON response. Check that the web app is deployed for external access.',
      })
    }

    if (!upstream.ok || !result.success || !result.url) {
      return jsonResponse(502, {
        success: false,
        error: result.error || `Apps Script upload failed (HTTP ${upstream.status}).`,
      })
    }

    return jsonResponse(200, {
      success: true,
      url: result.url,
      fileName: result.fileName || `RCY CYA - ${data.councilName}.png`,
    })
  } catch (error) {
    return jsonResponse(502, {
      success: false,
      error: `Could not contact Apps Script: ${error.message}`,
    })
  }
}
