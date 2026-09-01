import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, BarcodeFormat } from '@zxing/browser';
import { Camera, RefreshCw, AlertTriangle, CheckCircle2, X, Send } from 'lucide-react';
import { killAllCameraStreams } from '../services/cameraManager';

export default function BarcodeScannerView({
    onScanSuccess,
    onClose,
    isModal = false,
    title = "Pemindai Barcode Kamera",
    subtitle = "Arahkan barcode atau kode QR produk ke tengah bingkai kamera"
}) {
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const streamRef = useRef(null);
    const zxingReaderRef = useRef(null);
    const scanIntervalRef = useRef(null);
    const isMountedRef = useRef(true);
    const isScanningRef = useRef(false);
    const lastScanTimeRef = useRef(0);

    const [status, setStatus] = useState('starting');
    const [isSwitching, setIsSwitching] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [cameras, setCameras] = useState([]);
    const [selectedCameraId, setSelectedCameraId] = useState('');
    const [lastScanned, setLastScanned] = useState(null);
    const [torchOn, setTorchOn] = useState(false);
    const [hasTorch, setHasTorch] = useState(false);
    const [manualCodeInput, setManualCodeInput] = useState('');

    const triggerBeep = () => {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.type = 'sine';
            osc.frequency.setValueAtTime(950, ctx.currentTime);
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
            osc.start();
            osc.stop(ctx.currentTime + 0.18);
        } catch (e) {
        }
    };

    const stopActiveScanner = async () => {
        if (scanIntervalRef.current) {
            clearInterval(scanIntervalRef.current);
            scanIntervalRef.current = null;
        }

        if (streamRef.current) {
            try {
                streamRef.current.getTracks().forEach(track => {
                    track.enabled = false;
                    track.stop();
                });
            } catch (_) { }
            streamRef.current = null;
        }

        if (videoRef.current) {
            try {
                videoRef.current.pause();
                videoRef.current.srcObject = null;
            } catch (_) { }
        }

        killAllCameraStreams();

        await new Promise(resolve => setTimeout(resolve, 100));
    };

    const handleBarcodeDecoded = (decodedText) => {
        const now = Date.now();
        if (now - lastScanTimeRef.current < 1200) return;
        lastScanTimeRef.current = now;

        const cleanCode = String(decodedText || '').trim();
        if (!cleanCode) return;

        triggerBeep();
        setLastScanned(cleanCode);
        if (onScanSuccess) {
            onScanSuccess(cleanCode, { text: cleanCode });
        }
    };

    const findBestRearCamera = (deviceList) => {
        if (!deviceList || deviceList.length === 0) return null;

        const rearKeywords = ['back', 'rear', 'environment', 'belakang', 'utama', 'main', 'wide', '0, facing back', 'camera2 0', '0'];
        const backDevice = deviceList.find(d => {
            const label = (d.label || '').toLowerCase();
            return rearKeywords.some(kw => label.includes(kw));
        });
        if (backDevice) return backDevice.deviceId;

        const frontKeywords = ['front', 'selfie', 'user', 'depan', 'facing front', 'camera2 1'];
        const nonFrontDevice = deviceList.find(d => {
            const label = (d.label || '').toLowerCase();
            return label && !frontKeywords.some(kw => label.includes(kw));
        });
        if (nonFrontDevice) return nonFrontDevice.deviceId;

        return deviceList[0].deviceId;
    };

    const startScanner = async (targetDeviceId) => {
        if (!isMountedRef.current) return;

        if (status === 'running') {
            setIsSwitching(true);
        } else {
            setStatus('starting');
        }
        setErrorMessage('');
        setTorchOn(false);
        setHasTorch(false);

        await stopActiveScanner();
        if (!isMountedRef.current) return;

        try {
            let activeDeviceId = targetDeviceId;

            let videoDevices = [];
            try {
                const allDevices = await navigator.mediaDevices.enumerateDevices();
                videoDevices = allDevices.filter(d => d.kind === 'videoinput');
                if (videoDevices.length > 0) {
                    setCameras(videoDevices);
                }
            } catch (_) { }

            if (!activeDeviceId) {
                if (selectedCameraId) {
                    activeDeviceId = selectedCameraId;
                } else if (videoDevices.length > 0) {
                    activeDeviceId = findBestRearCamera(videoDevices);
                    if (activeDeviceId) {
                        setSelectedCameraId(activeDeviceId);
                    }
                }
            }

            let stream;
            try {
                const primaryConstraints = {
                    video: activeDeviceId ? {
                        deviceId: { exact: activeDeviceId },
                        width: { ideal: 1920, min: 640 },
                        height: { ideal: 1080, min: 480 }
                    } : {
                        facingMode: { ideal: 'environment' },
                        width: { ideal: 1920, min: 640 },
                        height: { ideal: 1080, min: 480 }
                    },
                    audio: false
                };
                stream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
            } catch (primaryErr) {
                console.warn("Primary HD constraints fallback:", primaryErr);
                try {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: activeDeviceId ? { deviceId: { exact: activeDeviceId } } : { facingMode: { ideal: 'environment' } },
                        audio: false
                    });
                } catch (fallbackErr) {
                    console.warn("Generic video fallback:", fallbackErr);
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: true,
                        audio: false
                    });
                }
            }

            if (!isMountedRef.current) {
                stream.getTracks().forEach(t => t.stop());
                return;
            }

            streamRef.current = stream;

            try {
                const updatedDevices = await navigator.mediaDevices.enumerateDevices();
                const videoInputs = updatedDevices.filter(d => d.kind === 'videoinput');
                if (videoInputs.length > 0) {
                    setCameras(videoInputs);
                    const currentTrack = stream.getVideoTracks()[0];
                    const trackSettings = currentTrack ? currentTrack.getSettings() : {};
                    if (trackSettings.deviceId && !targetDeviceId) {
                        setSelectedCameraId(trackSettings.deviceId);
                    }
                }
            } catch (_) { }

            const video = videoRef.current;
            if (video) {
                video.srcObject = stream;
                await video.play().catch(() => { });
            }

            try {
                const track = stream.getVideoTracks()[0];
                if (track) {
                    const capabilities = track.getCapabilities ? track.getCapabilities() : {};
                    if (capabilities.torch) {
                        setHasTorch(true);
                    }
                }
            } catch (_) { }

            const hints = new Map();
            hints.set(2, [
                BarcodeFormat.EAN_13,
                BarcodeFormat.EAN_8,
                BarcodeFormat.UPC_A,
                BarcodeFormat.UPC_E,
                BarcodeFormat.UPC_EAN_EXTENSION,
                BarcodeFormat.CODE_128,
                BarcodeFormat.CODE_39,
                BarcodeFormat.ITF,
                BarcodeFormat.QR_CODE
            ]);
            hints.set(3, true);

            const zxingReader = new BrowserMultiFormatReader(hints, {
                delayBetweenScanAttempts: 40
            });
            zxingReaderRef.current = zxingReader;

            let nativeDetector = null;
            if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
                try {
                    nativeDetector = new window.BarcodeDetector({
                        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
                    });
                } catch (_) { }
            }

            const offscreen = document.createElement('canvas');
            const offscreenCtx = offscreen.getContext('2d', { willReadFrequently: true });

            let rotationAngle = 0;

            scanIntervalRef.current = setInterval(async () => {
                if (!isMountedRef.current || isScanningRef.current) return;
                const videoEl = videoRef.current;
                if (!videoEl || videoEl.readyState < 2 || videoEl.paused) return;

                isScanningRef.current = true;
                try {
                    if (nativeDetector) {
                        try {
                            const barcodes = await nativeDetector.detect(videoEl);
                            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                                handleBarcodeDecoded(barcodes[0].rawValue);
                                isScanningRef.current = false;
                                return;
                            }
                        } catch (_) { }
                    }

                    const vWidth = videoEl.videoWidth || 1280;
                    const vHeight = videoEl.videoHeight || 720;

                    rotationAngle = (rotationAngle === 0) ? 90 : 0;

                    if (rotationAngle === 0) {
                        offscreen.width = vWidth;
                        offscreen.height = vHeight;
                        offscreenCtx.drawImage(videoEl, 0, 0, vWidth, vHeight);
                    } else {
                        offscreen.width = vHeight;
                        offscreen.height = vWidth;
                        offscreenCtx.save();
                        offscreenCtx.translate(vHeight / 2, vWidth / 2);
                        offscreenCtx.rotate((90 * Math.PI) / 180);
                        offscreenCtx.drawImage(videoEl, -vWidth / 2, -vHeight / 2);
                        offscreenCtx.restore();
                    }

                    try {
                        const result = zxingReader.decodeFromCanvas(offscreen);
                        if (result && result.getText()) {
                            handleBarcodeDecoded(result.getText());
                            isScanningRef.current = false;
                            return;
                        }
                    } catch (_) { }

                    const cropW = Math.floor(vWidth * 0.75);
                    const cropH = Math.floor(vHeight * 0.75);
                    const cropX = Math.floor((vWidth - cropW) / 2);
                    const cropY = Math.floor((vHeight - cropH) / 2);

                    offscreen.width = cropW;
                    offscreen.height = cropH;
                    offscreenCtx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

                    const imgData = offscreenCtx.getImageData(0, 0, cropW, cropH);
                    const data = imgData.data;
                    for (let i = 0; i < data.length; i += 4) {
                        const r = data[i];
                        const g = data[i + 1];
                        const b = data[i + 2];
                        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
                        const contrast = gray > 115 ? 255 : 0;
                        data[i] = contrast;
                        data[i + 1] = contrast;
                        data[i + 2] = contrast;
                    }
                    offscreenCtx.putImageData(imgData, 0, 0);

                    try {
                        const resultCrop = zxingReader.decodeFromCanvas(offscreen);
                        if (resultCrop && resultCrop.getText()) {
                            handleBarcodeDecoded(resultCrop.getText());
                            isScanningRef.current = false;
                            return;
                        }
                    } catch (_) { }

                } catch (err) {
                } finally {
                    isScanningRef.current = false;
                }
            }, 55);

            setStatus('running');
            setIsSwitching(false);
        } catch (err) {
            console.error("Gagal memulai kamera scanner:", err);
            setStatus('error');
            setIsSwitching(false);
            setErrorMessage(err.message || 'Tidak dapat mengakses perangkat kamera.');
            await stopActiveScanner();
        }
    };

    const toggleTorch = async () => {
        if (!streamRef.current || !hasTorch) return;
        try {
            const track = streamRef.current.getVideoTracks()[0];
            if (track) {
                const nextState = !torchOn;
                await track.applyConstraints({
                    advanced: [{ torch: nextState }]
                });
                setTorchOn(nextState);
            }
        } catch (e) {
            console.warn("Gagal mengubah status torch:", e);
        }
    };

    useEffect(() => {
        isMountedRef.current = true;

        if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
            navigator.mediaDevices.enumerateDevices()
                .then(devices => {
                    const videoDevices = devices.filter(d => d.kind === 'videoinput');
                    if (videoDevices.length > 0 && isMountedRef.current) {
                        setCameras(videoDevices);
                    }
                })
                .catch(() => { });
        }

        startScanner();

        return () => {
            isMountedRef.current = false;
            stopActiveScanner();
        };
    }, []);

    const handleCameraChange = async (e) => {
        const newCamId = e.target.value;
        if (!newCamId) return;
        setSelectedCameraId(newCamId);
        await startScanner(newCamId);
    };

    const handleManualSubmit = (e) => {
        e.preventDefault();
        if (!manualCodeInput.trim()) return;
        const code = manualCodeInput.trim();
        triggerBeep();
        setLastScanned(code);
        if (onScanSuccess) {
            onScanSuccess(code, null);
        }
        setManualCodeInput('');
    };

    return (
        <div className="barcode-scanner-wrapper" style={{
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            height: '100%',
            minHeight: isModal ? '320px' : '400px',
            background: '#090d16',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
            border: '1px solid var(--border-color)',
            position: 'relative'
        }}>
            <div style={{
                padding: '12px 16px',
                background: 'rgba(255, 255, 255, 0.03)',
                borderBottom: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '12px',
                zIndex: 2,
                position: 'relative'
            }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            backgroundColor: status === 'running' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                            color: status === 'running' ? '#10b981' : '#ef4444',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                        }}>
                            <Camera size={16} />
                        </div>
                        <div>
                            <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.2 }}>
                                {title}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                {subtitle}
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                        {cameras.length > 1 && (
                            <select
                                value={selectedCameraId}
                                onChange={handleCameraChange}
                                className="form-control"
                                style={{ padding: '3px 8px', fontSize: '0.72rem', height: '26px', maxWidth: '180px' }}
                            >
                                {cameras.map((c, idx) => {
                                    const devId = c.deviceId || c.id || `cam-${idx}`;
                                    const devLabel = c.label || `Kamera ${idx + 1}`;
                                    return (
                                        <option key={devId} value={devId}>
                                            {devLabel}
                                        </option>
                                    );
                                })}
                            </select>
                        )}

                        {hasTorch && (
                            <button
                                type="button"
                                className={`btn btn-sm ${torchOn ? 'btn-primary' : 'btn-outline'}`}
                                onClick={toggleTorch}
                                title={torchOn ? "Matikan Lampu Kilat" : "Nyalakan Lampu Kilat"}
                                style={{ padding: '2px 8px', fontSize: '0.7rem', height: '26px' }}
                            >
                                ⚡ Flash
                            </button>
                        )}

                        <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => startScanner(selectedCameraId)}
                            title="Muat Ulang Kamera"
                            style={{ padding: '2px 8px', fontSize: '0.7rem', height: '26px' }}
                        >
                            <RefreshCw size={12} />
                        </button>
                    </div>
                </div>

                {onClose && (
                    <button
                        type="button"
                        onClick={() => {
                            stopActiveScanner();
                            onClose();
                        }}
                        style={{
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid var(--border-color)',
                            borderRadius: 'var(--radius-sm)',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            width: '30px',
                            height: '30px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            transition: 'var(--transition)'
                        }}
                        title="Tutup Pemindai"
                    >
                        <X size={16} />
                    </button>
                )}
            </div>

            <div style={{
                flex: 1,
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#000000',
                minHeight: isModal ? '280px' : '360px',
                height: isModal ? '280px' : '360px',
                overflow: 'hidden'
            }}>
                <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        background: '#000000',
                        display: status === 'running' ? 'block' : 'none'
                    }}
                />

                {status === 'running' && (
                    <div style={{
                        position: 'absolute',
                        width: '75%',
                        maxWidth: '340px',
                        height: '65%',
                        maxHeight: '220px',
                        pointerEvents: 'none',
                        zIndex: 2,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                    }}>
                        <div style={{ position: 'absolute', top: 0, left: 0, width: '24px', height: '24px', borderTop: '3px solid #10b981', borderLeft: '3px solid #10b981', borderTopLeftRadius: '6px' }} />
                        <div style={{ position: 'absolute', top: 0, right: 0, width: '24px', height: '24px', borderTop: '3px solid #10b981', borderRight: '3px solid #10b981', borderTopRightRadius: '6px' }} />
                        <div style={{ position: 'absolute', bottom: 0, left: 0, width: '24px', height: '24px', borderBottom: '3px solid #10b981', borderLeft: '3px solid #10b981', borderBottomLeftRadius: '6px' }} />
                        <div style={{ position: 'absolute', bottom: 0, right: 0, width: '24px', height: '24px', borderBottom: '3px solid #10b981', borderRight: '3px solid #10b981', borderBottomRightRadius: '6px' }} />

                        <div style={{
                            position: 'absolute',
                            left: '4px',
                            right: '4px',
                            height: '2px',
                            background: 'linear-gradient(90deg, rgba(16, 185, 129, 0) 0%, #10b981 50%, rgba(16, 185, 129, 0) 100%)',
                            boxShadow: '0 0 10px #10b981, 0 0 18px #10b981',
                            animation: 'scannerLaser 2s ease-in-out infinite'
                        }} />
                    </div>
                )}

                {isSwitching && (
                    <div style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'rgba(0, 0, 0, 0.65)',
                        backdropFilter: 'blur(3px)',
                        color: 'white',
                        gap: '8px',
                        zIndex: 3
                    }}>
                        <RefreshCw size={22} className="spin-animation" style={{ color: 'var(--color-primary)' }} />
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Berpindah kamera...</span>
                    </div>
                )}

                {status === 'starting' && !isSwitching && (
                    <div style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'rgba(0, 0, 0, 0.75)',
                        color: 'white',
                        gap: '10px',
                        zIndex: 3
                    }}>
                        <RefreshCw size={28} className="spin-animation" style={{ color: 'var(--color-primary)' }} />
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Menghubungkan ke kamera...</span>
                    </div>
                )}

                {status === 'error' && (
                    <div style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'rgba(15, 23, 42, 0.95)',
                        padding: '20px',
                        textAlign: 'center',
                        gap: '12px',
                        zIndex: 3
                    }}>
                        <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.2)', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <AlertTriangle size={22} />
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#ef4444' }}>Kamera Tidak Dapat Diakses</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: '320px', lineHeight: 1.4 }}>
                            {errorMessage}
                        </div>
                        <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => startScanner(selectedCameraId)}
                            style={{ marginTop: '6px' }}
                        >
                            <RefreshCw size={14} /> Coba Akses Kembali
                        </button>
                    </div>
                )}
            </div>

            <form
                onSubmit={handleManualSubmit}
                style={{
                    padding: '8px 12px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    borderTop: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    zIndex: 2
                }}
            >
                <input
                    type="text"
                    className="form-control"
                    placeholder="Pindai atau Ketik Manual Kode UPC yang terlihat"
                    value={manualCodeInput}
                    onChange={(e) => setManualCodeInput(e.target.value)}
                    style={{ fontSize: '0.8rem', height: '32px', flex: 1 }}
                />
                <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    style={{ height: '32px', padding: '0 12px', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem' }}
                >
                    <Send size={13} /> Masukkan
                </button>
            </form>

            <div style={{
                padding: '6px 14px',
                background: 'rgba(255, 255, 255, 0.02)',
                borderTop: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '0.72rem',
                color: 'var(--text-muted)',
                zIndex: 2
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{
                        width: '7px',
                        height: '7px',
                        borderRadius: '50%',
                        backgroundColor: status === 'running' ? '#10b981' : '#ef4444',
                        boxShadow: status === 'running' ? '0 0 8px #10b981' : 'none'
                    }} />
                    <span>{status === 'running' ? 'Kamera Aktif (Jarak ideal 20 - 30 cm)' : 'Status: ' + status}</span>
                </div>

                {lastScanned && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#10b981', fontWeight: 600 }}>
                        <CheckCircle2 size={13} />
                        <span>Terakhir: {lastScanned}</span>
                    </div>
                )}
            </div>
        </div>
    );
}
