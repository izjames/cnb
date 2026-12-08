import process from 'node:process'

function jsonResponse(res, status, body) {
  return res.status(status).json(body)
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '4.5mb',
    },
  },
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return jsonResponse(res, 405, { success: false, error: 'Method not allowed.' })
  }

  let data = req.body
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data)
    } catch {
      return jsonResponse(res, 400, { success: false, error: 'Invalid upload request.' })
    }
  }

  if (
    !data
    || typeof data.fileData !== 'string'
    || !data.fileData
    || typeof data.councilName !== 'string'
    || !data.councilName
    || data.fileType !== 'image/jpeg'
  ) {
    return jsonResponse(res, 400, {
      success: false,
      error: 'A JPEG image and council name are required.',
    })
  }

  const appsScriptUrl = process.env.APPS_SCRIPT_URL
  if (!appsScriptUrl) {
    console.error('APPS_SCRIPT_URL is not configured.')
    return jsonResponse(res, 500, {
      success: false,
      error: 'The upload service is not configured. Please contact the site administrator.',
    })
  }

  try {
    const upstream = await fetch(appsScriptUrl, {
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
    } catch (error) {
      console.error('Apps Script returned a non-JSON response:', error)
      return jsonResponse(res, 502, {
        success: false,
        error: 'Apps Script returned a non-JSON response. Check that the web app is deployed for external access.',
      })
    }

    if (!upstream.ok || !result.success || !result.url) {
      const error = result.error || `Apps Script upload failed (HTTP ${upstream.status}).`
      console.error('Apps Script upload failed:', error)
      return jsonResponse(res, 502, { success: false, error })
    }

    return jsonResponse(res, 200, {
      success: true,
      url: result.url,
      fileName: result.fileName || `RCY CYA - ${data.councilName}.jpg`,
    })
  } catch (error) {
    console.error('Could not contact Apps Script:', error)
    return jsonResponse(res, 502, {
      success: false,
      error: `Could not contact Apps Script: ${error.message}`,
    })
  }
}