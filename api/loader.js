const express = require('express');
const crypto = require('crypto');
const app = express();

app.use(express.json());

// ค่า Secret Key สำหรับคำนวณ Signature และ Encryption
const SERVER_SECRET = "ZeionHub_Ultimate_Protection_Secret_2026";

// ระบบ Rate Limit เก็บประวัติ IP และเวลาล่าสุด
const rateLimitMap = new Map();

// สคริปต์หลักที่ต้องการให้ผู้ใช้รัน (นำไป Obfuscate ล่วงหน้าได้)
const RAW_LUA_SCRIPT = `
    print("========================================")
    print(" [Zeion Hub] Loaded Successfully!")
    print(" Welcome Player: " .. game:GetService("Players").LocalPlayer.Name)
    print("========================================")
`;

// ฟังก์ชันสร้าง Garbage Data เพื่อทำ Response Size Variance (ทำให้ขนาด Payload ไม่เท่ากันสักครั้ง)
function generateGarbage() {
    const size = Math.floor(Math.random() * 64) + 16; // สุ่มความยาว 16-80 ตัวอักษร
    return crypto.randomBytes(size).toString('hex');
}

// ฟังก์ชัน Encrypt สคริปต์ด้วย HWID + Time Window
function encryptPayload(rawScript, hwid, timestamp) {
    const timeWindow = Math.floor(timestamp / 30); // Key เปลี่ยนทุกๆ 30 วินาที
    const derivedKey = crypto.createHash('sha256')
        .update(hwid + SERVER_SECRET + timeWindow)
        .digest();

    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', derivedKey, iv);

    let encrypted = cipher.update(rawScript, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    return {
        iv: iv.toString('hex'),
        payload: encrypted,
        padding: generateGarbage() // ใส่ขยะสุ่ม
    };
}

// 404 Response HTML ปลอม
const FAKE_404_PAGE = `
<!DOCTYPE html>
<html>
<head><title>404 Not Found</title></head>
<body>
    <h1>404 Not Found</h1>
    <p>The requested URL was not found on this server.</p>
    <hr>
    <address>Apache/2.4.50 (Ubuntu) Server Port 80</address>
</body>
</html>
`;

app.post('/api/v1/fetch-core', async (req, res) => {
    const clientIP = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'] || '';
    const robloxUserId = req.headers['x-roblox-user-id'];
    const robloxPlaceId = req.headers['x-roblox-place-id'];

    // [เทคนิค Cloaking 404] ถ้าไม่มี Roblox User-Agent หรือไม่มี Headers ของ Roblox ให้ตอบเป็น 404 ปลอม
    if (!userAgent.includes('Roblox') || !robloxUserId || !robloxPlaceId) {
        return res.status(404).send(FAKE_404_PAGE);
    }

    // [เทคนิค 2: Rate Limiting] เช็คความถี่ในการส่ง Request
    const nowMs = Date.now();
    if (rateLimitMap.has(clientIP)) {
        const lastRequestTime = rateLimitMap.get(clientIP);
        if (nowMs - lastRequestTime < 2000) { // ถ้ายิงถี่กว่า 2 วินาที
            return res.status(429).json({ error: "Too many requests" });
        }
    }
    rateLimitMap.set(clientIP, nowMs);

    // [เทคนิค 2: Jitter Delay] สุ่มชะลอการตอบกลับ (500ms - 1500ms) ป้องกัน บอท / Automation
    const jitterDelay = Math.floor(Math.random() * (1500 - 500) + 500);
    await new Promise(resolve => setTimeout(resolve, jitterDelay));

    const { hwid, timestamp, handshakeHash } = req.body;

    // ตรวจสอบ Time Token (ส่งเกิน 10 วินาทีถือว่าโดน Replay Attack)
    const currentUnix = Math.floor(Date.now() / 1000);
    if (!timestamp || Math.abs(currentUnix - timestamp) > 10) {
        return res.status(401).json({ error: "Session expired" });
    }

    // ตรวจสอบ Handshake Signature
    const expectedHash = crypto.createHash('sha256')
        .update(hwid + timestamp + robloxUserId + SERVER_SECRET)
        .digest('hex');

    if (handshakeHash !== expectedHash) {
        return res.status(403).json({ error: "Handshake failed" });
    }

    // [เทคนิค 6: HWID Encryption + Size Variance] Encrypt Payload และส่งกลับ
    const encryptedResult = encryptPayload(RAW_LUA_SCRIPT, hwid, timestamp);
    res.json(encryptedResult);
});

app.listen(3000, () => {
    console.log("==========================================");
    console.log(" [Zeion Security Server] Active on Port 3000");
    console.log("==========================================");
});
        
