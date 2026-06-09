import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import './styles.css';

const API = '';

const pipelineNodes = [
  { id: 'upload', label: 'Upload', title: 'Video Intake', detail: 'Stage a CCTV clip and validate duration, format, and size.' },
  { id: 'detect', label: 'Detect', title: 'Object Detection', detail: 'YOLO scans every frame and maps object density.' },
  { id: 'motion', label: 'Motion', title: 'Motion Scoring', detail: 'Frame differencing highlights scene changes and activity spikes.' },
  { id: 'summary', label: 'Summary', title: 'Final Summary', detail: 'SSIM removes repetition and writes the annotated output video.' }
];

const objectClasses = [
  'Person', 'Vehicle', 'Bicycle', 'Motorcycle', 'Bus', 'Train', 'Truck',
  'Backpack', 'Handbag', 'Suitcase', 'Dog', 'Cat', 'Bird', 'Umbrella',
  'Fire Hydrant', 'Traffic Light', 'Stop Sign', 'Bench', 'Chair', 'Table'
];

function fileName(path) {
  return String(path || '').replace(/\\/g, '/').split('/').pop();
}

function formatSeconds(seconds = 0) {
  const value = Number(seconds) || 0;
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  const s = Math.floor(value % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function Icon({ name }) {
  const icons = {
    upload: 'M12 16V4m0 0 4 4m-4-4-4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
    play: 'M8 5v14l11-7z',
    live: 'M4 7h9l-2 3 2 3H4V7zm10 2 6-3v12l-6-3V9z',
    download: 'M12 3v12m0 0 4-4m-4 4-4-4M4 19h16',
    reset: 'M4 4v6h6M20 20v-6h-6M5 15a7 7 0 0 0 12 3M19 9A7 7 0 0 0 7 6',
    alert: 'M12 9v4m0 4h.01M10.3 4.3 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z',
    camera: 'M4 7h3l2-2h6l2 2h3v12H4V7zm8 9a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    chart: 'M4 19V5m5 14V9m5 10V7m5 12V3'
  };
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={icons[name] || icons.camera} />
    </svg>
  );
}

function MonitorWall({ activeNode }) {
  const group = useRef();
  const packet = useRef();
  const nodeRefs = useRef({});
  const curve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.2, -1.2, 2.2),
    new THREE.Vector3(-1.4, -0.42, 2.2),
    new THREE.Vector3(1.4, -0.42, 2.2),
    new THREE.Vector3(4.2, -1.2, 2.2)
  ]), []);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    if (group.current) {
      group.current.rotation.y = THREE.MathUtils.lerp(group.current.rotation.y, pointer.x * 0.18, 0.04);
      group.current.rotation.x = THREE.MathUtils.lerp(group.current.rotation.x, -pointer.y * 0.08, 0.04);
    }
    if (packet.current) {
      packet.current.position.copy(curve.getPoint((t * 0.12) % 1));
      packet.current.rotation.x += 0.04;
      packet.current.rotation.y += 0.06;
    }
    Object.entries(nodeRefs.current).forEach(([id, mesh], index) => {
      if (!mesh) return;
      const base = id === activeNode ? 1.45 : 1;
      mesh.scale.setScalar(base + Math.sin(t * 2.3 + index) * 0.08);
      mesh.material.emissiveIntensity = id === activeNode ? 1.4 : 0.55;
    });
  });

  const monitors = [];
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      monitors.push({ x: (col - 1) * 2.8, y: row ? 0.62 : -1.02, i: row * 3 + col });
    }
  }

  const nodePositions = {
    upload: [-4.2, -1.2, 2.2],
    detect: [-1.4, -0.42, 2.2],
    motion: [1.4, -0.42, 2.2],
    summary: [4.2, -1.2, 2.2]
  };

  return (
    <group ref={group}>
      <mesh rotation-x={-Math.PI / 2} position={[0, -2, 0]}>
        <planeGeometry args={[32, 24, 32, 24]} />
        <meshStandardMaterial color="#0b1a25" roughness={0.58} metalness={0.38} emissive="#07151d" />
      </mesh>
      <gridHelper args={[30, 30, '#49d4ff', '#173845']} position={[0, -1.96, 0]} />

      <group position={[0, 1.18, 0]}>
        {monitors.map((monitor) => (
          <group key={monitor.i} position={[monitor.x, monitor.y, 0]}>
            <mesh>
              <boxGeometry args={[2.42, 1.46, 0.16]} />
              <meshStandardMaterial color="#07111a" roughness={0.26} metalness={0.78} />
            </mesh>
            <mesh position={[0, 0, 0.09]}>
              <planeGeometry args={[2.12, 1.16]} />
              <meshStandardMaterial
                color={monitor.i % 3 === 0 ? '#102c38' : monitor.i % 3 === 1 ? '#18283a' : '#112c25'}
                emissive={monitor.i % 3 === 0 ? '#00a6c8' : monitor.i % 3 === 1 ? '#356eff' : '#26d98f'}
                emissiveIntensity={0.5}
                roughness={0.22}
                metalness={0.28}
              />
            </mesh>
            <SignalLine color={monitor.i % 2 ? '#74d8ff' : '#65f7b0'} />
          </group>
        ))}
      </group>

      <group position={[-5.1, 2.9, 1.1]} rotation={[-0.14, 0.48, 0.08]}>
        <mesh>
          <boxGeometry args={[1.42, 0.72, 0.82]} />
          <meshStandardMaterial color="#e9f2f5" roughness={0.32} metalness={0.52} />
        </mesh>
        <mesh position={[0, 0, 0.56]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.28, 0.36, 0.42, 36]} />
          <meshStandardMaterial color="#07111a" roughness={0.18} metalness={0.82} emissive="#194d63" emissiveIntensity={0.5} />
        </mesh>
        <mesh position={[0, 0, 3.1]} rotation-x={Math.PI / 2}>
          <coneGeometry args={[1.55, 5.1, 48, 1, true]} />
          <meshBasicMaterial color="#49d4ff" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      </group>

      <mesh>
        <tubeGeometry args={[curve, 96, 0.035, 12, false]} />
        <meshBasicMaterial color="#49d4ff" transparent opacity={0.58} />
      </mesh>
      <mesh ref={packet}>
        <octahedronGeometry args={[0.18, 0]} />
        <meshStandardMaterial color="#ffffff" emissive="#92ffff" emissiveIntensity={1.6} />
      </mesh>
      {Object.entries(nodePositions).map(([id, position]) => (
        <mesh key={id} position={position} ref={(mesh) => { nodeRefs.current[id] = mesh; }}>
          <sphereGeometry args={[0.28, 32, 32]} />
          <meshStandardMaterial
            color={id === activeNode ? '#6df7c1' : '#49d4ff'}
            emissive={id === activeNode ? '#6df7c1' : '#49d4ff'}
            roughness={0.18}
            metalness={0.24}
          />
        </mesh>
      ))}
      <Stars />
    </group>
  );
}

function SignalLine({ color }) {
  const geometry = useMemo(() => {
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setFromPoints([
      new THREE.Vector3(-0.82, 0.28, 0),
      new THREE.Vector3(-0.35, -0.18, 0),
      new THREE.Vector3(0.14, 0.18, 0),
      new THREE.Vector3(0.82, -0.28, 0)
    ]);
    return lineGeometry;
  }, []);

  return (
    <line geometry={geometry} position={[0, 0, 0.11]}>
      <lineBasicMaterial color={color} transparent opacity={0.84} />
    </line>
  );
}

function Stars() {
  const points = useRef();
  const positions = useMemo(() => {
    const values = new Float32Array(240 * 3);
    for (let i = 0; i < 240; i += 1) {
      values[i * 3] = (Math.random() - 0.5) * 22;
      values[i * 3 + 1] = Math.random() * 8 - 1.8;
      values[i * 3 + 2] = (Math.random() - 0.5) * 14;
    }
    return values;
  }, []);

  useFrame(({ clock }) => {
    if (points.current) points.current.rotation.y = clock.getElapsedTime() * 0.02;
  });

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={positions.length / 3} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial color="#b8ebff" size={0.035} transparent opacity={0.62} />
    </points>
  );
}

function SceneCanvas({ activeNode }) {
  return (
    <Canvas camera={{ position: [0, 3.2, 13.4], fov: 46 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <color attach="background" args={['#071019']} />
      <fog attach="fog" args={['#071019', 8, 34]} />
      <ambientLight intensity={0.38} />
      <directionalLight position={[2, 7, 7]} intensity={1.45} />
      <pointLight position={[-4, 3, 6]} color="#49d4ff" intensity={2.4} distance={24} />
      <Suspense fallback={null}>
        <MonitorWall activeNode={activeNode} />
      </Suspense>
    </Canvas>
  );
}

function UploadPanel({ onUploaded, onProcess, uploaded, processing, uploadProgress, setUploadProgress, options, setOptions, notice, setNotice, restrictedZones, setRestrictedZones }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [inputMode, setInputMode] = useState('file');
  const [videoUrl, setVideoUrl] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);

  function validate(file) {
    const extension = file.name.split('.').pop().toLowerCase();
    const allowed = ['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'];
    if (!allowed.includes(extension)) return 'Unsupported video format.';
    if (file.size > 500 * 1024 * 1024) return 'File too large. Maximum size is 500MB.';
    return '';
  }

  function upload(file) {
    const error = validate(file);
    if (error) {
      setNotice({ type: 'error', text: error });
      return;
    }

    const form = new FormData();
    form.append('video', file);
    const xhr = new XMLHttpRequest();
    setUploadProgress(1);
    setNotice({ type: 'info', text: 'Uploading video...' });

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) setUploadProgress(Math.round((event.loaded / event.total) * 100));
    });

    xhr.addEventListener('load', () => {
      setUploadProgress(0);
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status === 200 && data.success) {
          onUploaded(data);
          setNotice({ type: 'success', text: 'Video uploaded. Configure the analysis and start processing.' });
        } else {
          setNotice({ type: 'error', text: data.error || 'Upload failed.' });
        }
      } catch {
        setNotice({ type: 'error', text: 'Upload response could not be read.' });
      }
    });

    xhr.addEventListener('error', () => {
      setUploadProgress(0);
      setNotice({ type: 'error', text: 'Upload failed. Check the Flask server.' });
    });

    xhr.open('POST', `${API}/upload`);
    xhr.send(form);
  }

  function uploadFromUrl() {
    const trimmedUrl = videoUrl.trim();
    if (!trimmedUrl) {
      setNotice({ type: 'error', text: 'Paste a video URL first.' });
      return;
    }

    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setNotice({ type: 'error', text: 'Only http/https video URLs are supported.' });
      return;
    }

    setUrlLoading(true);
    setUploadProgress(8);
    setNotice({ type: 'info', text: 'Downloading video URL into the pipeline...' });

    fetch('/upload_url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: trimmedUrl })
    })
      .then((res) => res.json().then((data) => ({ status: res.status, data })))
      .then(({ status, data }) => {
        setUrlLoading(false);
        setUploadProgress(0);

        if (status === 200 && data.success) {
          onUploaded(data);
          setNotice({ type: 'success', text: 'URL video loaded. Configure the analysis and start processing.' });
          return;
        }

        setNotice({ type: 'error', text: data.error || 'Unable to load video URL.' });
      })
      .catch(() => {
        setUrlLoading(false);
        setUploadProgress(0);
        setNotice({ type: 'error', text: 'URL download failed. Check the URL or Flask server.' });
      });
  }

  return (
    <section className="panel-shell">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase text-cyanline">Control Surface</p>
          <h2 className="mt-1 text-2xl font-black text-white">Summarize CCTV Footage</h2>
        </div>
        <button className="icon-button" type="button" onClick={() => inputRef.current?.click()} aria-label="Choose video">
          <Icon name="upload" />
        </button>
      </div>

      {notice?.text && (
        <div className={`mt-5 rounded-lg border px-4 py-3 text-sm ${notice.type === 'error' ? 'border-red-400/40 bg-red-500/10 text-red-100' : notice.type === 'success' ? 'border-emerald-300/40 bg-emerald-500/10 text-emerald-100' : 'border-sky-300/40 bg-sky-500/10 text-sky-100'}`}>
          {notice.text}
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-black/25 p-1">
        <button className={`rounded-lg px-4 py-3 text-sm font-black transition ${inputMode === 'file' ? 'bg-cyanline/20 text-cyanline' : 'text-slate-300 hover:bg-white/10'}`} type="button" onClick={() => setInputMode('file')}>
          Upload File
        </button>
        <button className={`rounded-lg px-4 py-3 text-sm font-black transition ${inputMode === 'url' ? 'bg-cyanline/20 text-cyanline' : 'text-slate-300 hover:bg-white/10'}`} type="button" onClick={() => setInputMode('url')}>
          Video URL
        </button>
      </div>

      {inputMode === 'file' ? (
        <div
          className={`upload-zone mt-5 ${dragging ? 'upload-zone-active' : ''}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files?.[0];
            if (file) upload(file);
          }}
        >
          <input ref={inputRef} className="hidden" type="file" accept=".mp4,.avi,.mov,.mkv,.flv,.wmv,.webm" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) upload(file);
          }} />
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-lg border border-cyanline/40 bg-cyanline/10 text-cyanline">
            <Icon name="camera" />
          </div>
          <h3 className="mt-4 text-lg font-black text-white">Drop video or click to browse</h3>
          <p className="mt-1 text-sm text-slate-300">MP4, AVI, MOV, MKV, FLV, WMV, WEBM up to 500MB</p>
          {uploadProgress > 0 && (
            <div className="mt-5">
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-cyanline transition-all" style={{ width: `${uploadProgress}%` }} />
              </div>
              <p className="mt-2 text-xs font-bold text-cyanline">{uploadProgress}% uploaded</p>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-5 rounded-lg border border-cyanline/25 bg-black/25 p-5">
          <label className="field-label">
            Video URL
            <input
              className="field"
              type="url"
              value={videoUrl}
              onChange={(event) => setVideoUrl(event.target.value)}
              placeholder="https://example.com/cctv-footage.mp4 or https://youtu.be/..."
              disabled={urlLoading}
            />
          </label>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            Direct video links are downloaded into <span className="text-slate-200">static/uploads</span>. YouTube links are supported when <span className="text-slate-200">yt-dlp</span> is installed, then use the same summarization pipeline.
          </p>
          <button className="secondary-action mt-4 w-full" type="button" onClick={uploadFromUrl} disabled={urlLoading || processing}>
            <Icon name="download" />
            {urlLoading ? 'Downloading URL...' : 'Load Video URL'}
          </button>
          {uploadProgress > 0 && (
            <div className="mt-5">
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-cyanline transition-all" style={{ width: `${Math.max(uploadProgress, 16)}%` }} />
              </div>
              <p className="mt-2 text-xs font-bold text-cyanline">Preparing URL video</p>
            </div>
          )}
        </div>
      )}

      {uploaded?.source_url && (
        <div className="mt-4 rounded-lg border border-cyanline/20 bg-cyanline/10 p-3 text-sm text-cyan-100">
          <span className="font-black">Original URL:</span>
          <a className="ml-2 break-all underline decoration-cyanline/60" href={uploaded.source_url} target="_blank" rel="noreferrer">{uploaded.source_url}</a>
        </div>
      )}

      {uploaded && (
        <div className="mt-5 grid gap-3 rounded-lg border border-white/10 bg-white/[0.06] p-4 text-sm text-slate-200 sm:grid-cols-3">
          <Info label={uploaded.source_url ? 'Cached File' : 'File'} value={fileName(uploaded.filename)} />
          <Info label="Size" value={`${Number(uploaded.size_mb || 0).toFixed(2)} MB`} />
          <Info label="Duration" value={formatSeconds(uploaded.duration_seconds)} />
        </div>
      )}

      {uploaded && (
        <RestrictedZoneTool
          uploaded={uploaded}
          zones={restrictedZones}
          setZones={setRestrictedZones}
        />
      )}

      <div className="mt-5 grid gap-4">
        <label className="field-label">
          Object Focus
          <select className="field" value={options.selectedClass} onChange={(event) => setOptions({ ...options, selectedClass: event.target.value })}>
            <option value="">All Objects</option>
            {objectClasses.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>

        <RangeField label="Detection Confidence" value={options.confidence} min={0.1} max={0.95} step={0.05} suffix="" onChange={(value) => setOptions({ ...options, confidence: value })} />
        <RangeField label="Frame Reduction" value={options.reduction} min={10} max={90} step={10} suffix="%" onChange={(value) => setOptions({ ...options, reduction: value })} />
      </div>

      <button className="primary-action mt-6" type="button" disabled={!uploaded || processing} onClick={onProcess}>
        <Icon name="play" />
        {processing ? 'Processing Pipeline...' : 'Start 3D Analysis'}
      </button>
    </section>
  );
}

function RangeField({ label, value, min, max, step, suffix, onChange }) {
  const display = suffix ? `${value}${suffix}` : Number(value).toFixed(2);
  return (
    <label className="field-label">
      <span className="flex items-center justify-between">
        {label}
        <strong className="text-cyanline">{display}</strong>
      </span>
      <input className="range" type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function Info({ label, value }) {
  return (
    <div>
      <span className="block text-xs font-bold uppercase text-slate-400">{label}</span>
      <strong className="mt-1 block truncate text-white">{value}</strong>
    </div>
  );
}

function RestrictedZoneToolOld({ uploaded, zones, setZones }) {
  const [draftPoints, setDraftPoints] = useState([]);
  const [label, setLabel] = useState('');
  const [riskLevel, setRiskLevel] = useState('High Risk');
  const [targetClasses, setTargetClasses] = useState(['person']);
  const videoSrc = `/static/uploads/${fileName(uploaded?.filename)}`;

  function toggleClass(className) {
    setTargetClasses((current) => {
      if (current.includes(className)) {
        const next = current.filter((item) => item !== className);
        return next.length ? next : ['person'];
      }
      return [...current, className];
    });
  }

  function addPoint(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    setDraftPoints((current) => [...current, { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) }]);
  }

  function saveZone() {
    if (draftPoints.length < 3) return;
    const zoneNumber = zones.length + 1;
    setZones([
      ...zones,
      {
        id: `zone_${Date.now()}`,
        label: label.trim() || `Restricted Zone ${zoneNumber}`,
        risk_level: riskLevel,
        classes: targetClasses,
        points: draftPoints
      }
    ]);
    setLabel('');
    setDraftPoints([]);
  }

  function polygonPoints(points) {
    return points.map((point) => `${point.x * 100},${point.y * 100}`).join(' ');
  }

  return (
    <section className="mt-5 rounded-lg border border-amberline/30 bg-amberline/10 p-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-black uppercase text-amberline">Restricted Zone Drawing Tool</p>
          <h3 className="mt-1 text-lg font-black text-white">Draw police/army alert areas</h3>
        </div>
        <span className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs font-black uppercase text-slate-300">
          {zones.length} saved
        </span>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_220px]">
        <button
          className="relative aspect-video overflow-hidden rounded-lg border border-cyanline/30 bg-black text-left"
          type="button"
          onClick={addPoint}
        >
          <video className="h-full w-full object-contain opacity-80" src={videoSrc} muted preload="metadata" />
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            {zones.map((zone, index) => (
              <polygon
                key={zone.id}
                points={polygonPoints(zone.points)}
                fill={index % 2 ? 'rgba(109,247,193,0.18)' : 'rgba(255,193,7,0.18)'}
                stroke={index % 2 ? '#6df7c1' : '#ffc107'}
                strokeWidth="0.45"
              />
            ))}
            {draftPoints.length > 1 && (
              <polyline points={polygonPoints(draftPoints)} fill="none" stroke="#49d4ff" strokeWidth="0.55" />
            )}
            {draftPoints.length > 2 && (
              <polygon points={polygonPoints(draftPoints)} fill="rgba(73,212,255,0.16)" stroke="#49d4ff" strokeWidth="0.45" />
            )}
            {draftPoints.map((point, index) => (
              <circle key={`${point.x}-${point.y}-${index}`} cx={point.x * 100} cy={point.y * 100} r="1.4" fill="#ffffff" stroke="#49d4ff" strokeWidth="0.45" />
            ))}
          </svg>
          {!draftPoints.length && !zones.length ? (
            <span className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-sm font-black text-slate-200">
              Click on the video to mark restricted-zone corners
            </span>
          ) : null}
        </button>

        <div className="grid content-start gap-3">
          <label className="field-label">
            Zone Label
            <input className="field" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Gate, vault, border line" />
          </label>
          <label className="field-label">
            Risk
            <select className="field" value={riskLevel} onChange={(event) => setRiskLevel(event.target.value)}>
              <option>Medium Risk</option>
              <option>High Risk</option>
              <option>Critical Risk</option>
            </select>
          </label>
          <div>
            <span className="field-label">Trigger Objects</span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {['person', 'vehicle', 'all'].map((item) => (
                <button
                  key={item}
                  className={`rounded-lg border px-3 py-2 text-xs font-black uppercase transition ${targetClasses.includes(item) ? 'border-cyanline bg-cyanline/20 text-cyanline' : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'}`}
                  type="button"
                  onClick={() => toggleClass(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setDraftPoints((current) => current.slice(0, -1))} disabled={!draftPoints.length}>
              Undo
            </button>
            <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setDraftPoints([])} disabled={!draftPoints.length}>
              Clear
            </button>
          </div>
          <button className="primary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={saveZone} disabled={draftPoints.length < 3}>
            Save Zone
          </button>
        </div>
      </div>

      {zones.length ? (
        <div className="mt-4 grid gap-2">
          {zones.map((zone) => (
            <div className="flex flex-col justify-between gap-2 rounded-lg border border-white/10 bg-black/25 p-3 text-sm sm:flex-row sm:items-center" key={zone.id}>
              <div>
                <strong className="text-white">{zone.label}</strong>
                <p className="text-slate-400">{zone.risk_level} · {zone.classes.join(', ')} · {zone.points.length} points</p>
              </div>
              <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setZones(zones.filter((item) => item.id !== zone.id))}>
                Remove
              </button>
            </div>
          ))}
          <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setZones([])}>
            Reset All Zones
          </button>
        </div>
      ) : null}
    </section>
  );
}

function RestrictedZoneTool({ uploaded, zones, setZones }) {
  const [draftPoints, setDraftPoints] = useState([]);
  const [label, setLabel] = useState('');
  const [riskLevel, setRiskLevel] = useState('High Risk');
  const [targetClasses, setTargetClasses] = useState(['person']);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [videoSize, setVideoSize] = useState({ width: 16, height: 9 });
  const videoSrc = `/static/uploads/${fileName(uploaded?.filename)}`;
  const previewSrc = `/api/upload_frame/${encodeURIComponent(fileName(uploaded?.filename))}?v=${encodeURIComponent(uploaded?.filename || '')}`;

  function toggleClass(className) {
    setTargetClasses((current) => {
      if (current.includes(className)) {
        const next = current.filter((item) => item !== className);
        return next.length ? next : ['person'];
      }
      return [...current, className];
    });
  }

  function videoContentRect(containerRect) {
    const videoAspect = videoSize.width / Math.max(1, videoSize.height);
    const containerAspect = containerRect.width / Math.max(1, containerRect.height);

    if (containerAspect > videoAspect) {
      const width = containerRect.height * videoAspect;
      return {
        left: containerRect.left + (containerRect.width - width) / 2,
        top: containerRect.top,
        width,
        height: containerRect.height
      };
    }

    const height = containerRect.width / videoAspect;
    return {
      left: containerRect.left,
      top: containerRect.top + (containerRect.height - height) / 2,
      width: containerRect.width,
      height
    };
  }

  function addPoint(event) {
    const rect = videoContentRect(event.currentTarget.getBoundingClientRect());
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    setDraftPoints((current) => [...current, { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) }]);
  }

  function saveZone(closeAfter = false) {
    if (draftPoints.length < 3) return;
    const zoneNumber = zones.length + 1;
    setZones([
      ...zones,
      {
        id: `zone_${Date.now()}`,
        label: label.trim() || `Restricted Zone ${zoneNumber}`,
        risk_level: riskLevel,
        classes: targetClasses,
        points: draftPoints
      }
    ]);
    setLabel('');
    setDraftPoints([]);
    if (closeAfter) setDrawingOpen(false);
  }

  function polygonPoints(points) {
    return points.map((point) => `${point.x * 100},${point.y * 100}`).join(' ');
  }

  function openDrawingView(event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    setDrawingOpen(true);
  }

  function ZoneSurface({ interactive = false, large = false }) {
    const aspect = videoSize.width / Math.max(1, videoSize.height);
    return (
      <div
        className={`relative grid place-items-center overflow-hidden rounded-lg border border-cyanline/30 bg-black ${interactive ? 'cursor-crosshair' : 'cursor-pointer'} ${large ? 'h-[min(74vh,760px)] w-full' : 'aspect-video w-full'}`}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        onPointerDown={interactive ? addPoint : undefined}
      >
        <img
          className="pointer-events-none h-full w-full object-contain opacity-90"
          src={previewSrc}
          alt="Restricted zone preview frame"
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth && image.naturalHeight) {
              setVideoSize({ width: image.naturalWidth, height: image.naturalHeight });
            }
          }}
          onError={(event) => { event.currentTarget.style.opacity = 0.25; }}
        />
        <div className="pointer-events-none absolute grid h-full max-h-full max-w-full place-items-center" style={{ aspectRatio: `${aspect}` }}>
          <svg className="h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            {zones.map((zone, index) => (
              <polygon
                key={zone.id}
                points={polygonPoints(zone.points)}
                fill={index % 2 ? 'rgba(109,247,193,0.18)' : 'rgba(255,193,7,0.18)'}
                stroke={index % 2 ? '#6df7c1' : '#ffc107'}
                strokeWidth={large ? '0.25' : '0.45'}
              />
            ))}
            {draftPoints.length > 1 && (
              <polyline points={polygonPoints(draftPoints)} fill="none" stroke="#49d4ff" strokeWidth={large ? '0.35' : '0.55'} />
            )}
            {draftPoints.length > 2 && (
              <polygon points={polygonPoints(draftPoints)} fill="rgba(73,212,255,0.16)" stroke="#49d4ff" strokeWidth={large ? '0.3' : '0.45'} />
            )}
            {draftPoints.map((point, index) => (
              <circle key={`${point.x}-${point.y}-${index}`} cx={point.x * 100} cy={point.y * 100} r={large ? '0.8' : '1.4'} fill="#ffffff" stroke="#49d4ff" strokeWidth="0.35" />
            ))}
          </svg>
        </div>
        {!draftPoints.length && !zones.length ? (
          <span className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-sm font-black text-slate-200">
            {large ? 'Click corners on the large frame to draw the restricted zone' : 'Tap to open large drawing view'}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <section className="mt-5 rounded-lg border border-amberline/30 bg-amberline/10 p-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-black uppercase text-amberline">Restricted Zone Drawing Tool</p>
          <h3 className="mt-1 text-lg font-black text-white">Draw police/army alert areas</h3>
        </div>
        <span className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs font-black uppercase text-slate-300">
          {zones.length} saved
        </span>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_220px]">
        <button
          className="block w-full rounded-lg text-left outline-none ring-cyanline/40 transition hover:ring-2 focus-visible:ring-2"
          type="button"
          onClick={openDrawingView}
          onPointerUp={openDrawingView}
          aria-label="Open large restricted-zone drawing view"
        >
          <ZoneSurface />
        </button>

        <div className="grid content-start gap-3">
          <label className="field-label">
            Zone Label
            <input className="field" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Gate, vault, border line" />
          </label>
          <label className="field-label">
            Risk
            <select className="field" value={riskLevel} onChange={(event) => setRiskLevel(event.target.value)}>
              <option>Medium Risk</option>
              <option>High Risk</option>
              <option>Critical Risk</option>
            </select>
          </label>
          <div>
            <span className="field-label">Trigger Objects</span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {['person', 'vehicle', 'all'].map((item) => (
                <button
                  key={item}
                  className={`rounded-lg border px-3 py-2 text-xs font-black uppercase transition ${targetClasses.includes(item) ? 'border-cyanline bg-cyanline/20 text-cyanline' : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'}`}
                  type="button"
                  onClick={() => toggleClass(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="secondary-action col-span-2 min-h-10 px-3 py-2 text-sm" type="button" onClick={openDrawingView} onPointerUp={openDrawingView}>
              Open Large Drawing View
            </button>
            <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setDraftPoints((current) => current.slice(0, -1))} disabled={!draftPoints.length}>
              Undo
            </button>
            <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setDraftPoints([])} disabled={!draftPoints.length}>
              Clear
            </button>
          </div>
          <button className="primary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => saveZone(false)} disabled={draftPoints.length < 3}>
            Save Zone
          </button>
        </div>
      </div>

      {zones.length ? (
        <div className="mt-4 grid gap-2">
          {zones.map((zone) => (
            <div className="flex flex-col justify-between gap-2 rounded-lg border border-white/10 bg-black/25 p-3 text-sm sm:flex-row sm:items-center" key={zone.id}>
              <div>
                <strong className="text-white">{zone.label}</strong>
                <p className="text-slate-400">{zone.risk_level} / {zone.classes.join(', ')} / {zone.points.length} points</p>
              </div>
              <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setZones(zones.filter((item) => item.id !== zone.id))}>
                Remove
              </button>
            </div>
          ))}
          <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setZones([])}>
            Reset All Zones
          </button>
        </div>
      ) : null}

      {drawingOpen && createPortal(
        <div className="fixed inset-0 z-[9999] grid place-items-center bg-black/85 p-3 backdrop-blur-md sm:p-4">
          <article className="grid max-h-[96vh] w-full max-w-[1500px] overflow-auto rounded-lg border border-cyanline/30 bg-panel p-3 shadow-control sm:p-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div>
              <div className="mb-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-black uppercase text-amberline">Large Zone Marker</p>
                  <h2 className="text-2xl font-black text-white">Mark restricted-area corners</h2>
                </div>
                <button className="secondary-action min-h-10 px-4 py-2" type="button" onClick={() => setDrawingOpen(false)}>
                  Close
                </button>
              </div>
              <ZoneSurface interactive large />
            </div>

            <aside className="mt-4 grid content-start gap-3 lg:ml-4 lg:mt-0">
              <div className="rounded-lg border border-white/10 bg-white/[0.06] p-4 text-sm leading-6 text-slate-300">
                Click each corner of the restricted area. Minimum 3 points are needed. The saved polygon is applied to every frame during processing.
              </div>
              <label className="field-label">
                Zone Label
                <input className="field" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Gate, vault, border line" />
              </label>
              <label className="field-label">
                Risk
                <select className="field" value={riskLevel} onChange={(event) => setRiskLevel(event.target.value)}>
                  <option>Medium Risk</option>
                  <option>High Risk</option>
                  <option>Critical Risk</option>
                </select>
              </label>
              <div>
                <span className="field-label">Trigger Objects</span>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {['person', 'vehicle', 'all'].map((item) => (
                    <button
                      key={item}
                      className={`rounded-lg border px-3 py-2 text-xs font-black uppercase transition ${targetClasses.includes(item) ? 'border-cyanline bg-cyanline/20 text-cyanline' : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'}`}
                      type="button"
                      onClick={() => toggleClass(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setDraftPoints((current) => current.slice(0, -1))} disabled={!draftPoints.length}>
                  Undo
                </button>
                <button className="secondary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => setDraftPoints([])} disabled={!draftPoints.length}>
                  Clear
                </button>
              </div>
              <button className="primary-action min-h-10 px-3 py-2 text-sm" type="button" onClick={() => saveZone(true)} disabled={draftPoints.length < 3}>
                Save Zone
              </button>
              <span className="text-sm font-black text-cyanline">{draftPoints.length} point{draftPoints.length === 1 ? '' : 's'} marked</span>
            </aside>
          </article>
        </div>,
        document.body
      )}
    </section>
  );
}

function ProcessingOverlay({ progress, stage }) {
  if (!stage) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/80 px-4 backdrop-blur-md">
      <div className="w-full max-w-xl rounded-lg border border-cyanline/30 bg-panel/95 p-7 shadow-control">
        <div className="mx-auto h-28 w-28 animate-spin rounded-full border-4 border-cyanline/20 border-t-cyanline" />
        <h2 className="mt-6 text-center text-2xl font-black text-white">{stage}</h2>
        <div className="mt-5 h-3 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-cyanline to-mintline transition-all" style={{ width: `${progress}%` }} />
        </div>
        <p className="mt-3 text-center text-sm font-bold text-cyanline">{progress}%</p>
      </div>
    </div>
  );
}

function ResultsView({ data, uploadedSource, onReset }) {
  const outputName = fileName(data.output_path);
  const topFrames = data.top_frames || [];
  const zoneViolations = data.restricted_zone_analysis?.violations || [];
  const [activeEvidence, setActiveEvidence] = useState(null);
  const originalSourceUrl = uploadedSource?.source_url || data.source_url;
  const originalLocalSrc = `/static/uploads/${fileName(uploadedSource?.filename || data.input_filename)}`;

  function frameImageSrc(frame) {
    const path = frame.image_path || `/api/frame/${frame.frame_index}`;
    const separator = path.includes('?') ? '&' : '?';
    return `${path}${separator}v=${encodeURIComponent(outputName || Date.now())}`;
  }

  function openEvidenceFrame(frameIndex, details = {}) {
    const matchedFrame = topFrames.find((item) => item.frame_index === frameIndex);
    if (matchedFrame) {
      setActiveEvidence({ ...matchedFrame, ...details, rank: details.rank || 'Risk', src: frameImageSrc(matchedFrame) });
      return;
    }

    setActiveEvidence({
      frame_index: frameIndex,
      importance_score: details.importance_score ?? details.score ?? 0,
      motion: details.motion ?? 0,
      object_count: details.object_count ?? 0,
      is_selected: details.is_selected ?? 1,
      event: details.event || 'Restricted Zone Evidence',
      explanation: details.explanation || details.reason || 'Restricted-zone evidence selected from the processed video.',
      causality_metrics: details.causality_metrics || null,
      evidence_boxes: details.evidence_boxes || [],
      rank: details.rank || 'Zone',
      src: `/api/frame/${frameIndex}?v=${encodeURIComponent(outputName || Date.now())}`
    });
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <TopNav onNavigate={() => {}} active="results" />
      <section className="mx-auto w-[min(1440px,calc(100%-24px))] py-8">
        <div className="result-hero">
          <div>
            <p className="text-xs font-black uppercase text-mintline">Analysis Complete</p>
            <h1 className="mt-2 text-4xl font-black md:text-6xl">Surveillance Summary Ready</h1>
            <p className="mt-4 max-w-2xl text-slate-300">Review the original clip, summarized output, activity timeline, and the top evidence frames selected by the scoring pipeline.</p>
          </div>
          <div className="complexity-orb">
            <span>SCI</span>
            <strong>{Number(data.sci || 0).toFixed(3)}</strong>
            <em>{data.complexity_level || 'Low'}</em>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <Metric title="Original Duration" value={data.original_duration_str} />
          <Metric title="Summary Duration" value={data.summary_duration_str} />
          <Metric title="Reduction" value={`${Number(data.reduction_percentage || 0).toFixed(1)}%`} />
          <Metric title="Frames Kept" value={`${data.summary_frames}/${data.original_frames}`} />
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_360px]">
          <section className="glass-card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-xl font-black">3D Analysis Output</h2>
              <button className="secondary-action" type="button" onClick={() => { window.location.href = `/download/${outputName}`; }}>
                <Icon name="download" /> Download
              </button>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <VideoBox
                title={originalSourceUrl ? 'Original URL Video' : 'Original Video'}
                src={originalSourceUrl || originalLocalSrc}
                fallbackSrc={originalSourceUrl ? originalLocalSrc : ''}
                sourceUrl={originalSourceUrl}
              />
              <VideoBox title="Summarized Video" src={`/static/uploads/output/${outputName}`} />
            </div>
          </section>

          <aside className="glass-card">
            <h2 className="text-xl font-black">Pipeline Details</h2>
            <div className="mt-4 grid gap-3">
              <Info label="Selected Class" value={data.selected_class || 'All Objects'} />
              <Info label="Confidence" value={Number(data.confidence || 0.5).toFixed(2)} />
              <Info label="Reduction Target" value={`${Number(data.reduction_factor || 0.5) * 100}%`} />
              <Info label="Output Size" value={`${Number(data.output_size_mb || 0).toFixed(2)} MB`} />
            </div>
            <button className="primary-action mt-6" type="button" onClick={onReset}>
              <Icon name="reset" /> Process Another Video
            </button>
          </aside>
        </div>

        <section className="glass-card mt-6">
          <h2 className="text-xl font-black">Frame Selection Timeline</h2>
          <div className="mt-4 flex min-h-16 flex-wrap content-start gap-1">
            {(data.timeline_data || []).map((selected, index) => (
              <span key={index} className={`h-3 min-w-2 flex-1 rounded-sm ${selected ? 'bg-mintline' : 'bg-white/10'}`} title={`Frame ${index}`} />
            ))}
          </div>
        </section>

        <section className="glass-card mt-6">
          <h2 className="text-xl font-black">Selected Event Segments</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {(data.summary_segments || []).length ? data.summary_segments.map((segment, index) => (
              <article className="rounded-lg border border-white/10 bg-black/25 p-4" key={`${segment.start_frame}-${segment.end_frame}-${index}`}>
                <span className="text-xs font-black uppercase text-cyanline">Segment {index + 1}</span>
                <strong className="mt-2 block text-white">Frames {segment.start_frame} - {segment.end_frame}</strong>
                <p className="mt-2 text-sm text-slate-300">
                  {formatSeconds(segment.start_time)} to {formatSeconds(segment.end_time)}
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  Duration {Number(segment.duration || 0).toFixed(2)}s
                </p>
              </article>
            )) : (
              <p className="text-sm text-slate-300">No segment metadata returned.</p>
            )}
          </div>
        </section>

        <section className="glass-card mt-6">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-black uppercase text-amberline">Dynamic Security Insight</p>
              <h2 className="mt-1 text-xl font-black">AI Risk Timeline</h2>
            </div>
            <p className="max-w-2xl text-sm text-slate-400">Generated from actual objects, motion, frame scores, and event segments in this video.</p>
          </div>
          <div className="mt-4 grid gap-4">
            {(data.risk_timeline || []).length ? data.risk_timeline.map((event) => (
              <RiskTimelineCard key={`${event.segment_index}-${event.start_frame}-${event.end_frame}`} event={event} onEvidenceClick={(frame) => openEvidenceFrame(frame, {
                event: event.event,
                explanation: event.reason,
                importance_score: event.max_importance_score,
                motion: event.max_motion,
                object_count: event.max_object_count,
                rank: 'Risk'
              })} />
            )) : (
              <div className="rounded-lg border border-white/10 bg-black/25 p-5 text-sm text-slate-300">
                No risk events were generated for this summary.
              </div>
            )}
          </div>
        </section>

        <section className="glass-card mt-6">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-black uppercase text-red-300">Operational Alerts</p>
              <h2 className="mt-1 text-xl font-black">Restricted Zone Violations</h2>
            </div>
            <p className="max-w-2xl text-sm text-slate-400">Built from your drawn polygons and real YOLO detections, then forced into the summary when a violation is found.</p>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {zoneViolations.length ? zoneViolations.map((violation, index) => (
              <article className="rounded-lg border border-red-300/25 bg-red-500/10 p-4" key={`${violation.zone_id}-${violation.start_frame}-${index}`}>
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <p className="text-xs font-black uppercase text-red-200">
                      {formatSeconds(violation.start_time)} - {formatSeconds(violation.end_time)}
                    </p>
                    <h3 className="mt-1 text-lg font-black text-white">{violation.zone_label}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-300">{violation.reason}</p>
                  </div>
                  <span className={`inline-flex w-fit rounded-lg border px-3 py-2 text-sm font-black ${riskClass(violation.risk_level)}`}>
                    {violation.risk_level}
                  </span>
                </div>
                <div className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
                  <MetricPill label="Evidence Frame" value={`#${violation.evidence_frame}`} />
                  <MetricPill label="Duration" value={`${Number(violation.duration || 0).toFixed(2)}s`} />
                  <MetricPill label="Zone Points" value={(violation.zone_points || []).length} />
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {Object.entries(violation.object_counts || {}).length ? Object.entries(violation.object_counts).map(([name, count]) => (
                    <span className="rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-xs font-black uppercase text-slate-300" key={name}>
                      {name}: {count}
                    </span>
                  )) : <span className="text-sm text-slate-400">No object counts returned.</span>}
                  <button className="secondary-action ml-auto min-h-10 px-4 py-2 text-sm" type="button" onClick={() => openEvidenceFrame(violation.evidence_frame, {
                    event: 'Restricted Zone Violation',
                    explanation: violation.reason,
                    object_count: Object.values(violation.object_counts || {}).reduce((sum, value) => sum + Number(value || 0), 0),
                    rank: 'Zone'
                  })}>
                    View Evidence
                  </button>
                </div>
              </article>
            )) : (
              <div className="rounded-lg border border-white/10 bg-black/25 p-5 text-sm text-slate-300">
                No restricted-zone violations were detected. Draw zones before processing to enable this feature.
              </div>
            )}
          </div>
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-2">
          <MiniChart title="Motion Intensity" values={data.motion_data || []} color="#49d4ff" />
          <MiniChart title="Importance Scores" values={data.importance_data || []} color="#6df7c1" />
        </section>

        <section className="glass-card mt-6">
          <h2 className="text-xl font-black">Top Evidence Frames</h2>
          <p className="mt-2 text-sm text-slate-400">Click any frame to inspect the detection image, score, motion, object count, and generated explanation.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {topFrames.length ? topFrames.map((frame, index) => (
              <button className="evidence-card text-left" key={`${frame.frame_index}-${index}`} type="button" onClick={() => setActiveEvidence({ ...frame, rank: index + 1, src: frameImageSrc(frame) })}>
                <FrameImage src={frameImageSrc(frame)} frameIndex={frame.frame_index} compact />
                <div className="mt-3">
                  <span className="text-xs font-black uppercase text-cyanline">#{index + 1} Frame {frame.frame_index}</span>
                  <h3 className="mt-1 font-black text-white">{frame.event || 'Normal Activity'}</h3>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <MetricPill label="Score" value={Number(frame.importance_score || 0).toFixed(3)} />
                    <MetricPill label="Objects" value={frame.object_count ?? 0} />
                  </div>
                </div>
              </button>
            )) : (
              <div className="rounded-lg border border-white/10 bg-black/25 p-5 text-sm text-slate-300">No top-frame evidence returned by the processing pipeline.</div>
            )}
          </div>
        </section>
      </section>
      {activeEvidence && (
        <EvidenceModal frame={activeEvidence} onClose={() => setActiveEvidence(null)} />
      )}
    </main>
  );
}

function FrameImage({ src, frameIndex, compact = false }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className={`${compact ? 'h-36' : 'h-[60vh]'} grid w-full place-items-center rounded-lg border border-red-400/30 bg-red-500/10 p-4 text-center text-sm text-red-100`}>
        Frame image unavailable: #{frameIndex}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`Frame ${frameIndex}`}
      className={`${compact ? 'h-36 object-cover' : 'max-h-[62vh] object-contain'} w-full rounded-lg border border-white/10 bg-black`}
      onError={() => setFailed(true)}
    />
  );
}

function MetricPill({ label, value }) {
  return (
    <span className="rounded-lg border border-white/10 bg-white/[0.06] px-2 py-2">
      <strong className="block text-[10px] uppercase text-slate-400">{label}</strong>
      <em className="not-italic text-white">{value}</em>
    </span>
  );
}

function EvidenceModal({ frame, onClose }) {
  const metrics = frame.causality_metrics || {};
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-md">
      <article className="grid max-h-[92vh] w-full max-w-6xl overflow-auto rounded-lg border border-white/10 bg-panel p-4 shadow-control lg:grid-cols-[minmax(0,1.4fr)_380px]">
        <div>
          <FrameImage src={frame.src} frameIndex={frame.frame_index} />
        </div>
        <aside className="mt-4 lg:ml-5 lg:mt-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase text-cyanline">Evidence #{frame.rank}</p>
              <h2 className="mt-1 text-2xl font-black text-white">Frame {frame.frame_index}</h2>
            </div>
            <button className="secondary-action min-h-10 px-4 py-2" type="button" onClick={onClose}>Close</button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <MetricPill label="Event" value={frame.event || 'Normal'} />
            <MetricPill label="Selected" value={frame.is_selected ? 'Yes' : 'No'} />
            <MetricPill label="Score" value={Number(frame.importance_score || 0).toFixed(4)} />
            <MetricPill label="Motion" value={`${(Number(frame.motion || 0) * 100).toFixed(1)}%`} />
            <MetricPill label="Objects" value={frame.object_count ?? 0} />
            <MetricPill label="Boxes" value={(frame.evidence_boxes || []).length} />
          </div>

          <div className="mt-5 rounded-lg border border-white/10 bg-white/[0.06] p-4">
            <h3 className="font-black text-white">Why this frame</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">{frame.explanation || 'No explanation was returned for this frame.'}</p>
          </div>

          <div className="mt-5 rounded-lg border border-white/10 bg-white/[0.06] p-4">
            <h3 className="font-black text-white">Causality Metrics</h3>
            <div className="mt-3 grid gap-2 text-sm text-slate-300">
              <span>Object change: <strong className="text-white">{metrics.obj_change ?? 'N/A'}</strong></span>
              <span>Object ratio: <strong className="text-white">{typeof metrics.obj_ratio === 'number' ? `${((metrics.obj_ratio - 1) * 100).toFixed(0)}%` : 'N/A'}</strong></span>
              <span>Motion ratio: <strong className="text-white">{typeof metrics.motion_ratio === 'number' ? `${((metrics.motion_ratio - 1) * 100).toFixed(0)}%` : 'N/A'}</strong></span>
              <span>Vehicles: <strong className="text-white">{metrics.vehicle_count ?? 'N/A'}</strong></span>
              <span>Persons: <strong className="text-white">{metrics.person_count ?? 'N/A'}</strong></span>
            </div>
          </div>
        </aside>
      </article>
    </div>
  );
}

function Metric({ title, value }) {
  return (
    <div className="glass-card">
      <span className="text-xs font-black uppercase text-slate-400">{title}</span>
      <strong className="mt-2 block text-2xl font-black text-white">{value || '-'}</strong>
    </div>
  );
}

function riskClass(level = '') {
  if (level.includes('Critical')) return 'border-red-400/40 bg-red-500/10 text-red-100';
  if (level.includes('High')) return 'border-orange-300/40 bg-orange-500/10 text-orange-100';
  if (level.includes('Medium')) return 'border-amber-300/40 bg-amber-500/10 text-amber-100';
  return 'border-emerald-300/40 bg-emerald-500/10 text-emerald-100';
}

function RiskTimelineCard({ event, onEvidenceClick }) {
  const objectCounts = event.object_counts || {};
  const topObjects = Object.entries(objectCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  return (
    <article className="rounded-lg border border-white/10 bg-black/25 p-4">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
        <div>
          <p className="text-xs font-black uppercase text-cyanline">
            {formatSeconds(event.start_time)} - {formatSeconds(event.end_time)}
          </p>
          <h3 className="mt-1 text-lg font-black text-white">{event.event}</h3>
          <p className="mt-2 text-sm leading-6 text-slate-300">{event.reason}</p>
        </div>
        <span className={`inline-flex w-fit rounded-lg border px-3 py-2 text-sm font-black ${riskClass(event.risk_level)}`}>
          {event.risk_level} {(Number(event.risk_score || 0) * 100).toFixed(0)}%
        </span>
      </div>

      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <MetricPill label="Evidence Frame" value={`#${event.evidence_frame}`} />
        <MetricPill label="Max Motion" value={`${(Number(event.max_motion || 0) * 100).toFixed(1)}%`} />
        <MetricPill label="Max Score" value={Number(event.max_importance_score || 0).toFixed(3)} />
        <MetricPill label="Objects" value={event.max_object_count ?? 0} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {topObjects.length ? topObjects.map(([name, count]) => (
          <span className="rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-xs font-black uppercase text-slate-300" key={name}>
            {name}: {count}
          </span>
        )) : (
          <span className="text-sm text-slate-400">No dominant objects detected.</span>
        )}
        <button className="secondary-action ml-auto min-h-10 px-4 py-2 text-sm" type="button" onClick={() => onEvidenceClick?.(event.evidence_frame)}>
          View Evidence
        </button>
      </div>
    </article>
  );
}

function VideoBox({ title, src, fallbackSrc = '', sourceUrl = '' }) {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [usedFallback, setUsedFallback] = useState(false);

  useEffect(() => {
    setCurrentSrc(src);
    setUsedFallback(false);
  }, [src]);

  return (
    <div>
      <h3 className="mb-2 text-sm font-black uppercase text-slate-300">{title}</h3>
      <video
        className="aspect-video w-full rounded-lg border border-white/10 bg-black object-contain"
        controls
        src={currentSrc}
        onError={() => {
          if (fallbackSrc && !usedFallback) {
            setCurrentSrc(fallbackSrc);
            setUsedFallback(true);
          }
        }}
      />
      {sourceUrl && (
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Source URL: <a className="break-all text-cyanline underline decoration-cyanline/50" href={sourceUrl} target="_blank" rel="noreferrer">{sourceUrl}</a>
          {usedFallback ? <span className="ml-1 text-amberline">Remote playback failed, showing cached copy.</span> : null}
        </p>
      )}
    </div>
  );
}

function MiniChart({ title, values, color }) {
  const points = values.length ? values : [0];
  return (
    <section className="glass-card">
      <h2 className="text-xl font-black">{title}</h2>
      <div className="mt-4 flex h-56 items-end gap-1 rounded-lg border border-white/10 bg-black/20 p-4">
        {points.map((value, index) => (
          <span key={index} className="flex-1 rounded-t" style={{ height: `${Math.max(4, Number(value) * 100)}%`, background: color }} />
        ))}
      </div>
    </section>
  );
}

function LiveView({ onResult, onHome }) {
  const [cameras, setCameras] = useState([0]);
  const [camera, setCamera] = useState('0');
  const [streaming, setStreaming] = useState(false);
  const [streamUrl, setStreamUrl] = useState('');
  const [streamLoaded, setStreamLoaded] = useState(false);
  const [state, setState] = useState({ intent: 'Waiting for stream', detections: [] });
  const [message, setMessage] = useState('Select a camera and start live analysis.');
  const [evidence, setEvidence] = useState(null);
  const [processingLive, setProcessingLive] = useState(false);

  useEffect(() => {
    fetch('/api/cameras').then((res) => res.json()).then((data) => {
      if (data.cameras?.length) setCameras(data.cameras);
    }).catch(() => setMessage('Camera list unavailable. Camera 0 can still be tried.'));
  }, []);

  useEffect(() => {
    if (!streaming) return undefined;
    const timer = window.setInterval(() => {
      fetch(`/api/live_state?ts=${Date.now()}`).then((res) => res.json()).then(setState).catch(() => {});
    }, 1000);
    return () => window.clearInterval(timer);
  }, [streaming]);

  function startStream() {
    const url = `/video_feed?camera=${encodeURIComponent(camera)}&ts=${Date.now()}`;
    setEvidence(null);
    setStreamLoaded(false);
    setStreamUrl(url);
    setStreaming(true);
    setMessage('Connecting to webcam stream...');
  }

  function stopAndProcess() {
    if (!streaming || processingLive) {
      setMessage('Start a stream before processing live capture.');
      return;
    }

    setStreaming(false);
    setStreamUrl('');
    setStreamLoaded(false);
    setProcessingLive(true);
    setMessage('Closing stream and preparing captured frames...');

    window.setTimeout(() => {
      setMessage('Processing captured live segment...');
      fetch('/process_live', { method: 'POST' })
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setMessage(data.error);
          setProcessingLive(false);
          return;
        }
        setProcessingLive(false);
        onResult(data, data.input_filename);
      })
      .catch(() => {
        setProcessingLive(false);
        setMessage('Live processing failed.');
      });
    }, 450);
  }

  function showEvidence(detection) {
    fetch('/api/evidence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ box: detection.box, label: detection.class })
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setMessage(data.error);
          return;
        }
        setEvidence({ image: `/${data.image}`, label: data.label || detection.class });
      })
      .catch(() => setMessage('Unable to load evidence crop.'));
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <TopNav active="live" onNavigate={(screen) => screen === 'home' ? onHome() : null} />
      <section className="mx-auto grid w-[min(1400px,calc(100%-24px))] gap-6 py-8 xl:grid-cols-[1fr_420px]">
        <div className="glass-card min-h-[70vh]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase text-cyanline">Live 3D Monitor</p>
              <h1 className="mt-1 text-4xl font-black">Camera Analysis</h1>
            </div>
            <button className="secondary-action" onClick={onHome} type="button">Home</button>
          </div>
          <div className="live-monitor mt-6 overflow-hidden rounded-lg border border-cyanline/20 bg-black">
            {streamUrl ? (
              <img
                className="aspect-video w-full object-contain"
                src={streamUrl}
                alt="Live stream"
                onLoad={() => {
                  setStreamLoaded(true);
                  setMessage('Webcam stream connected.');
                }}
                onError={() => {
                  setStreaming(false);
                  setStreamUrl('');
                  setStreamLoaded(false);
                  setMessage('Webcam could not be opened. Check permissions or close other camera apps.');
                }}
              />
            ) : (
              <div className="live-placeholder grid aspect-video place-items-center bg-[radial-gradient(circle_at_center,rgba(73,212,255,0.2),transparent_35%),#03070c]">
                <div className="text-center">
                  <Icon name="live" />
                  <p className="mt-3 text-slate-300">{message}</p>
                </div>
              </div>
            )}
          </div>
          <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.06] p-4 text-sm text-slate-300">
            <strong className="text-white">Status:</strong> {message}
            {streaming && !streamLoaded ? <span className="ml-2 text-cyanline">Waiting for first frame...</span> : null}
          </div>
        </div>

        <aside className="panel-shell">
          <h2 className="text-2xl font-black text-white">Live Controls</h2>
          <label className="field-label mt-5">
            Camera Index
            <select className="field" value={camera} onChange={(event) => setCamera(event.target.value)}>
              {cameras.map((item) => <option key={item} value={item}>Camera {item}</option>)}
            </select>
          </label>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button className="primary-action" type="button" onClick={startStream} disabled={streaming || processingLive}>
              <Icon name="play" /> Start
            </button>
            <button className="secondary-action" type="button" onClick={stopAndProcess} disabled={!streaming || processingLive}>
              {processingLive ? 'Processing' : 'Stop'}
            </button>
          </div>
          <div className="mt-6 rounded-lg border border-white/10 bg-white/[0.06] p-4">
            <span className="text-xs font-black uppercase text-slate-400">Intent</span>
            <strong className="mt-1 block text-xl text-white">{state.intent || 'Waiting for stream'}</strong>
          </div>
          <div className="mt-5">
            <h3 className="text-sm font-black uppercase text-slate-300">Detected Objects</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {(state.detections || []).length ? state.detections.map((detection, index) => (
                <button
                  className="rounded-lg border border-cyanline/30 bg-cyanline/10 px-3 py-2 text-sm text-cyan-100 transition hover:border-mintline/60"
                  key={`${detection.class}-${index}`}
                  type="button"
                  onClick={() => showEvidence(detection)}
                >
                  {detection.class} {(Number(detection.confidence || 0) * 100).toFixed(1)}%
                </button>
              )) : <span className="text-sm text-slate-400">No detections yet.</span>}
            </div>
          </div>
        </aside>
      </section>
      {evidence && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-lg border border-white/10 bg-panel p-4 shadow-control">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-xl font-black">Evidence</h2>
              <button className="secondary-action min-h-10 px-4 py-2" type="button" onClick={() => setEvidence(null)}>Close</button>
            </div>
            <img className="max-h-[70vh] w-full rounded-lg object-contain" src={evidence.image} alt={evidence.label} />
            <p className="mt-3 font-black text-cyanline">{evidence.label}</p>
          </div>
        </div>
      )}
    </main>
  );
}

function TopNav({ active, onNavigate }) {
  return (
    <nav className="sticky top-0 z-40 border-b border-white/10 bg-ink/90 backdrop-blur">
      <div className="mx-auto flex h-16 w-[min(1440px,calc(100%-24px))] items-center justify-between">
        <button className="flex items-center gap-3 text-left" type="button" onClick={() => onNavigate?.('home')}>
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-cyanline/15 text-cyanline"><Icon name="camera" /></span>
          <span>
            <strong className="block text-sm font-black text-white">VisionGuard</strong>
            <span className="block text-xs text-slate-400">AI CCTV Summarization Platform</span>
          </span>
        </button>
        <div className="flex gap-2">
          <button className={`nav-pill ${active === 'home' ? 'nav-pill-active' : ''}`} type="button" onClick={() => onNavigate?.('home')}>Studio</button>
          <button className={`nav-pill ${active === 'live' ? 'nav-pill-active' : ''}`} type="button" onClick={() => onNavigate?.('live')}>Live</button>
        </div>
      </div>
    </nav>
  );
}

function StudioView({ onLive, onResult }) {
  const [activeNode, setActiveNode] = useState('upload');
  const [uploaded, setUploaded] = useState(null);
  const [options, setOptions] = useState({ selectedClass: '', confidence: 0.5, reduction: 50 });
  const [notice, setNotice] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [restrictedZones, setRestrictedZones] = useState([]);

  function fakeProgress() {
    const stages = ['Extracting frames', 'Running YOLO detection', 'Scoring motion and objects', 'Removing redundant frames', 'Rendering summary'];
    let value = 4;
    let index = 0;
    setStage(stages[0]);
    setProgress(value);
    return window.setInterval(() => {
      value = Math.min(96, value + Math.max(1, Math.round((100 - value) * 0.04)));
      index = Math.min(stages.length - 1, Math.floor(value / 22));
      setStage(stages[index]);
      setProgress(value);
    }, 500);
  }

  function processVideo() {
    if (!uploaded || processing) return;
    setProcessing(true);
    setActiveNode('detect');
    const timer = fakeProgress();

    fetch('/process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: uploaded.filename,
        selected_class: options.selectedClass || null,
        confidence: options.confidence,
        reduction_factor: options.reduction / 100,
        source_url: uploaded.source_url || null,
        restricted_zones: restrictedZones
      })
    })
      .then((res) => res.json())
      .then((data) => {
        window.clearInterval(timer);
        if (!data.success) {
          setNotice({ type: 'error', text: data.error || 'Processing failed.' });
          setProcessing(false);
          setStage('');
          return;
        }
        setActiveNode('summary');
        setProgress(100);
        setStage('Analysis complete');
        window.setTimeout(() => onResult(data, uploaded), 450);
      })
      .catch(() => {
        window.clearInterval(timer);
        setNotice({ type: 'error', text: 'Processing failed. Check the Flask server.' });
        setProcessing(false);
        setStage('');
      });
  }

  return (
    <main className="min-h-screen overflow-hidden bg-ink text-white">
      <TopNav active="home" onNavigate={(screen) => screen === 'live' ? onLive() : null} />
      <section className="relative min-h-[calc(100vh-64px)]">
        <div className="absolute inset-0">
          <SceneCanvas activeNode={activeNode} />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/70 to-ink/20" />

        <div className="relative z-10 mx-auto grid w-[min(1440px,calc(100%-24px))] gap-8 py-8 xl:grid-cols-[minmax(0,1fr)_520px]">
          <section className="flex min-h-[680px] flex-col justify-center">
            <p className="text-xs font-black uppercase text-cyanline">Interactive AI CCTV Studio</p>
            <h1 className="mt-4 max-w-4xl text-5xl font-black leading-none md:text-7xl">Intelligent Surveillance Analytics Platform</h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">A cinematic control room for your existing Flask pipeline: upload footage, tune detection, watch the analysis stages, then inspect the summarized output.</p>

            <div className="mt-8 grid max-w-3xl gap-3 sm:grid-cols-4">
              {pipelineNodes.map((node) => (
                <button key={node.id} className={`node-button ${activeNode === node.id ? 'node-button-active' : ''}`} type="button" onClick={() => setActiveNode(node.id)}>
                  <span>{node.label}</span>
                  <small>{node.title}</small>
                </button>
              ))}
            </div>

            <div className="mt-5 max-w-2xl rounded-lg border border-cyanline/30 bg-ink/60 p-5 backdrop-blur">
              <h2 className="text-xl font-black">{pipelineNodes.find((node) => node.id === activeNode)?.title}</h2>
              <p className="mt-2 text-slate-300">{pipelineNodes.find((node) => node.id === activeNode)?.detail}</p>
            </div>
          </section>

          <UploadPanel
            uploaded={uploaded}
            onUploaded={(data) => {
              setUploaded(data);
              setRestrictedZones([]);
              setActiveNode('detect');
            }}
            onProcess={processVideo}
            processing={processing}
            uploadProgress={uploadProgress}
            setUploadProgress={setUploadProgress}
            options={options}
            setOptions={setOptions}
            notice={notice}
            setNotice={setNotice}
            restrictedZones={restrictedZones}
            setRestrictedZones={setRestrictedZones}
          />
        </div>
      </section>
      <ProcessingOverlay progress={progress} stage={stage} />
    </main>
  );
}

function App() {
  const [screen, setScreen] = useState(window.location.pathname === '/live' ? 'live' : 'home');
  const [result, setResult] = useState(null);
  const [uploadedSource, setUploadedSource] = useState(null);

  function showScreen(next) {
    if (next === 'live') {
      window.location.href = '/live';
      return;
    }
    if (next === 'home') {
      window.location.href = '/';
      return;
    }
    setScreen(next);
    window.history.pushState({}, '', next === 'live' ? '/live' : '/');
  }

  function showResult(data, source) {
    setResult(data);
    if (typeof source === 'string') {
      setUploadedSource({ filename: source, source_url: data.source_url || null });
    } else {
      setUploadedSource(source || { filename: data.input_filename || '', source_url: data.source_url || null });
    }
    setScreen('results');
    window.history.pushState({}, '', '/');
  }

  useEffect(() => {
    const handler = () => setScreen(window.location.pathname === '/live' ? 'live' : 'home');
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, []);

  if (screen === 'results' && result) {
    return <ResultsView data={result} uploadedSource={uploadedSource} onReset={() => { setResult(null); setUploadedSource(null); showScreen('home'); }} />;
  }

  if (screen === 'live') {
    return <LiveView onResult={showResult} onHome={() => showScreen('home')} />;
  }

  return <StudioView onLive={() => showScreen('live')} onResult={showResult} />;
}

createRoot(document.getElementById('root')).render(<App />);
