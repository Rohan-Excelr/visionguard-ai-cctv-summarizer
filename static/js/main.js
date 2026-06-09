/**
 * CCTV Video Summarization - Main JavaScript
 * Handles frontend logic, file uploads, and API communication
 */

// ==========================================
// Global Variables
// ==========================================

let uploadedFilename = null;
let isProcessing = false;
let uploadedVideoMeta = {
    name: '',
    sizeBytes: 0,
    sizeMb: 0,
    durationSeconds: 0
};
let processingTracker = null;

// Extract filename from path (handles both / and \ separators)
function getFilename(filepath) {
    return filepath.replace(/\\/g, '/').split('/').pop();
}

// ==========================================
// Drag & Drop Upload
// ==========================================

const uploadArea = document.getElementById('uploadArea');
const videoInput = document.getElementById('videoInput');

if (uploadArea && videoInput) {
    // Click to upload
    uploadArea.addEventListener('click', () => videoInput.click());

    // Drag over
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });

    // Drag leave
    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('dragover');
    });

    // Drop
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleFileSelect(files[0]);
        }
    });

    // File input change
    videoInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleFileSelect(e.target.files[0]);
        }
    });
}

// ==========================================
// File Upload Handler
// ==========================================

function handleFileSelect(file) {
    console.log('File selected:', file.name);

    // Validate file type
    const allowedTypes = ['video/mp4', 'video/x-msvideo', 'video/quicktime', 
                         'video/x-matroska', 'video/x-flv', 'video/x-ms-wmv'];
    const allowedExtensions = ['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'];
    
    const fileExtension = file.name.split('.').pop().toLowerCase();
    
    if (!allowedExtensions.includes(fileExtension)) {
        showError('Invalid file type. Please upload a video file.');
        return;
    }

    // Validate file size (500MB)
    const maxSize = 500 * 1024 * 1024;
    if (file.size > maxSize) {
        showError('File too large. Maximum size is 500MB.');
        return;
    }

    // Display file info
    const fileSize = (file.size / (1024 * 1024)).toFixed(2);
    const duration = Math.round(file.size / (1024 * 100)); // Rough estimate
    uploadedVideoMeta = {
        name: file.name,
        sizeBytes: file.size,
        sizeMb: Number(fileSize),
        durationSeconds: duration
    };
    
    document.getElementById('fileName').textContent = file.name;
    document.getElementById('fileSize').textContent = fileSize + ' MB';
    document.getElementById('fileDuration').textContent = 'Analyzing...';
    
    document.getElementById('fileInfo').style.display = 'block';
    document.getElementById('processingCard').style.display = 'none';

    // Upload file
    uploadFile(file);
}

function uploadFile(file) {
    const formData = new FormData();
    formData.append('video', file);

    // Show progress bar
    const uploadProgress = document.getElementById('uploadProgress');
    const progressBar = document.getElementById('progressBar');
    const progressText = document.getElementById('progressText');
    
    uploadProgress.style.display = 'block';

    const xhr = new XMLHttpRequest();

    // Upload progress
    xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
            const percentComplete = (e.loaded / e.total) * 100;
            progressBar.style.width = percentComplete + '%';
            progressText.textContent = `Uploading... ${Math.round(percentComplete)}%`;
        }
    });

    // Upload complete
    xhr.addEventListener('load', () => {
        uploadProgress.style.display = 'none';
        
        if (xhr.status === 200) {
            const response = JSON.parse(xhr.responseText);
            
            if (response.success) {
                console.log('Upload successful:', response);
                uploadedFilename = response.filename;
                
                // Update UI
                document.getElementById('fileDuration').textContent = 
                    formatSeconds(response.duration_seconds);
                uploadedVideoMeta.durationSeconds = response.duration_seconds || uploadedVideoMeta.durationSeconds;
                
                // Show processing options
                document.getElementById('processingCard').style.display = 'block';
                
                showSuccess('Video uploaded successfully!');
            } else {
                showError(response.error || 'Upload failed');
            }
        } else {
            showError('Upload failed. Status: ' + xhr.status);
        }
    });

    // Upload error
    xhr.addEventListener('error', () => {
        uploadProgress.style.display = 'none';
        showError('Upload failed. Please try again.');
    });

    xhr.open('POST', '/upload');
    xhr.send(formData);
}

// ==========================================
// Video Processing
// ==========================================

const processingForm = document.getElementById('processingForm');

if (processingForm) {
    processingForm.addEventListener('submit', (e) => {
        e.preventDefault();
        
        if (!uploadedFilename) {
            showError('Please upload a video first');
            return;
        }

        processVideo();
    });
}

function processVideo() {
    if (isProcessing) {
        showWarning('Processing already in progress');
        return;
    }

    isProcessing = true;

    const selectedClass = document.getElementById('objectClass').value;
    const confidence = parseFloat(document.getElementById('confidence').value);
    const reduction = parseFloat(document.getElementById('reduction').value) / 100;

    console.log('Processing video:', {
        filename: uploadedFilename,
        selectedClass,
        confidence,
        reduction
    });

    // Show processing status
    document.getElementById('processingCard').style.display = 'none';
    document.getElementById('processingStatus').style.display = 'block';

    const payload = {
        filename: uploadedFilename,
        selected_class: selectedClass || null,
        confidence: confidence,
        reduction_factor: reduction
    };

    resetProcessingUI();
    showLoading();
    startProcessingProgress({
        durationSeconds: uploadedVideoMeta.durationSeconds,
        sizeMb: uploadedVideoMeta.sizeMb,
        reductionFactor: reduction,
        selectedClass
    });

    // Send processing request
    fetch('/process', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            console.log('Processing successful:', data);
            finishProcessingProgress(() => {
                hideLoading();
                window.resultData = data;
                displayResults(data);
            });
        } else {
            stopProcessingProgress();
            hideLoading();
            showError(data.error || 'Processing failed');
            isProcessing = false;
            document.getElementById('processingStatus').style.display = 'none';
            document.getElementById('processingCard').style.display = 'block';
        }
    })
    .catch(error => {
        console.error('Error:', error);
        stopProcessingProgress();
        hideLoading();
        showError('Processing error: ' + error.message);
        isProcessing = false;
        document.getElementById('processingStatus').style.display = 'none';
        document.getElementById('processingCard').style.display = 'block';
    });
}

function resetProcessingUI() {
    updateProcessingUI({
        progress: 0,
        message: 'Preparing video pipeline',
        label: 'Estimated progress',
        loaderText: 'INITIALIZING'
    });
}

function estimateProcessingDuration({ durationSeconds = 0, sizeMb = 0, reductionFactor = 0.5 }) {
    const estimatedSeconds = 12 + (durationSeconds * 0.32) + (sizeMb * 0.85) + (reductionFactor * 18);
    return Math.max(18, Math.min(300, estimatedSeconds));
}

function getProcessingStages(selectedClass) {
    const targetLabel = selectedClass ? ` for ${selectedClass}` : '';

    return [
        { until: 8, message: 'Preparing video pipeline', loaderText: 'BOOTING' },
        { until: 24, message: 'Extracting frames from video', loaderText: 'EXTRACTING' },
        { until: 52, message: `Running object detection${targetLabel}`, loaderText: 'ANALYZING' },
        { until: 74, message: 'Scoring motion and scene changes', loaderText: 'SCORING' },
        { until: 90, message: 'Building summarized video output', loaderText: 'RENDERING' },
        { until: 96, message: 'Finalizing result package', loaderText: 'FINALIZING' }
    ];
}

function startProcessingProgress({ durationSeconds, sizeMb, reductionFactor, selectedClass }) {
    stopProcessingProgress();

    const estimatedDuration = estimateProcessingDuration({ durationSeconds, sizeMb, reductionFactor });
    const stages = getProcessingStages(selectedClass);
    const startedAt = Date.now();

    processingTracker = window.setInterval(() => {
        const elapsedSeconds = (Date.now() - startedAt) / 1000;
        const normalized = Math.min(elapsedSeconds / estimatedDuration, 0.985);
        const eased = 1 - Math.pow(1 - normalized, 2.25);
        const progress = Math.min(96, Math.max(3, Math.round(eased * 96)));
        const currentStage = stages.find((stage) => progress <= stage.until) || stages[stages.length - 1];

        updateProcessingUI({
            progress,
            message: currentStage.message,
            label: 'Estimated progress',
            loaderText: currentStage.loaderText
        });
    }, 250);
}

function stopProcessingProgress() {
    if (processingTracker) {
        window.clearInterval(processingTracker);
        processingTracker = null;
    }
}

function finishProcessingProgress(onComplete) {
    stopProcessingProgress();

    let progress = getCurrentProgressValue();
    updateProcessingUI({
        progress,
        message: 'Packaging final results',
        label: 'Finishing up',
        loaderText: 'COMPLETING'
    });

    const completionTimer = window.setInterval(() => {
        progress = Math.min(progress + 2, 100);
        updateProcessingUI({
            progress,
            message: progress >= 100 ? 'Processing complete' : 'Packaging final results',
            label: progress >= 100 ? 'Done' : 'Finishing up',
            loaderText: progress >= 100 ? 'COMPLETE' : 'COMPLETING'
        });

        if (progress >= 100) {
            window.clearInterval(completionTimer);
            isProcessing = false;
            const processingStatus = document.getElementById('processingStatus');
            if (processingStatus) {
                processingStatus.style.display = 'none';
            }
            window.setTimeout(() => {
                if (typeof onComplete === 'function') {
                    onComplete();
                }
            }, 250);
        }
    }, 40);
}

function getCurrentProgressValue() {
    const progressBar = document.getElementById('processingProgressBar');
    return Number.parseInt(progressBar?.dataset.progress || '0', 10) || 0;
}

function updateProcessingUI({ progress = 0, message = 'Processing video...', label = 'Estimated progress', loaderText = 'LOADING' }) {
    const safeProgress = Math.max(0, Math.min(100, Math.round(progress)));
    const statusMessage = document.getElementById('statusMessage');
    const progressBar = document.getElementById('processingProgressBar');
    const progressLabel = document.getElementById('processingEstimateLabel');
    const inlineLoaderText = document.getElementById('inlineLoaderText');
    const overlayMessage = document.getElementById('loadingMessage');
    const overlayProgress = document.getElementById('processingProgress');
    const overlayLabel = document.getElementById('processingProgressLabel');
    const overlayLoaderText = document.getElementById('overlayLoaderText');

    if (statusMessage) {
        statusMessage.textContent = message;
    }

    if (progressBar) {
        progressBar.style.width = `${safeProgress}%`;
        progressBar.textContent = `${safeProgress}%`;
        progressBar.setAttribute('aria-valuenow', String(safeProgress));
        progressBar.dataset.progress = String(safeProgress);
    }

    if (progressLabel) {
        progressLabel.textContent = label;
    }

    if (inlineLoaderText) {
        inlineLoaderText.textContent = loaderText;
    }

    if (overlayMessage) {
        overlayMessage.textContent = message;
    }

    if (overlayProgress) {
        overlayProgress.textContent = `${safeProgress}%`;
    }

    if (overlayLabel) {
        overlayLabel.textContent = label;
    }

    if (overlayLoaderText) {
        overlayLoaderText.textContent = loaderText;
    }
}

function displayResults(data) {
    // Display results page
    const resultsHTML = `
        <div class="results-shell" id="resultsContainer">
            <section class="results-hero">
                <div class="results-hero-copy">
                    <span class="results-eyebrow">Analysis Complete</span>
                    <h1>Surveillance Summary Ready</h1>
                    <p>
                        Review the original footage, the condensed output, and the activity pattern across the full timeline.
                    </p>
                </div>
                <div class="results-hero-badge">
                    <span class="results-hero-badge-label">Scene Complexity</span>
                    <strong>${data.complexity_level}</strong>
                    <span>SCI ${data.sci.toFixed(3)}</span>
                </div>
            </section>

            <div class="row g-4 mb-4">
                <div class="col-md-6 col-xl-3">
                    <div class="stat-card">
                        <div class="stat-icon original">
                            <i class="fas fa-video"></i>
                        </div>
                        <div class="stat-content">
                            <h6>Original Duration</h6>
                            <h4>${data.original_duration_str}</h4>
                        </div>
                    </div>
                </div>
                <div class="col-md-6 col-xl-3">
                    <div class="stat-card">
                        <div class="stat-icon summarized">
                            <i class="fas fa-compress"></i>
                        </div>
                        <div class="stat-content">
                            <h6>Summary Duration</h6>
                            <h4>${data.summary_duration_str}</h4>
                        </div>
                    </div>
                </div>
                <div class="col-md-6 col-xl-3">
                    <div class="stat-card">
                        <div class="stat-icon reduction">
                            <i class="fas fa-chart-pie"></i>
                        </div>
                        <div class="stat-content">
                            <h6>Reduction %</h6>
                            <h4>${data.reduction_percentage.toFixed(1)}%</h4>
                        </div>
                    </div>
                </div>
                <div class="col-md-6 col-xl-3">
                    <div class="stat-card">
                        <div class="stat-icon frames">
                            <i class="fas fa-images"></i>
                        </div>
                        <div class="stat-content">
                            <h6>Frames Kept</h6>
                            <h4>${data.summary_frames}/${data.original_frames}</h4>
                        </div>
                    </div>
                </div>
            </div>

            <div class="results-layout">
                <div class="results-main">
                    <div class="card shadow-lg border-0 mb-4 results-card results-card-video">
                        <div class="card-header results-card-header results-card-header-primary py-3 d-flex justify-content-between align-items-center">
                            <h5 class="mb-0">
                                <i class="fas fa-video"></i> Video Comparison
                            </h5>
                            <span class="badge bg-${data.complexity_level === 'High' ? 'danger' : data.complexity_level === 'Medium' ? 'warning' : 'success'} results-chip"
                                  title="Scene Complexity Index">
                                SCI: ${data.sci.toFixed(3)} (${data.complexity_level})
                            </span>
                        </div>
                        <div class="card-body">
                            <div class="video-comparison-container">
                                <div class="video-box">
                                    <h4><i class="fas fa-film"></i> Original Video</h4>
                                    <video id="originalVideo" controls>
                                        <source src="/static/uploads/${getFilename(uploadedFilename)}" type="video/mp4">
                                        Your browser does not support the video tag.
                                    </video>
                                </div>
                                <div class="video-box">
                                    <h4><i class="fas fa-compress"></i> Summarized Video</h4>
                                    <video id="summaryVideo" controls>
                                        <source src="/static/uploads/output/${getFilename(data.output_path)}" type="video/mp4">
                                        Your browser does not support the video tag.
                                    </video>
                                </div>
                            </div>
                            <div class="results-actions">
                                <button class="btn btn-success" onclick="downloadVideo('${getFilename(data.output_path)}')">
                                    <i class="fas fa-download"></i> Download Summary Video
                                </button>
                                <button class="btn btn-secondary" onclick="location.reload()">
                                    <i class="fas fa-redo"></i> Process Another Video
                                </button>
                            </div>
                        </div>
                    </div>

                    <div class="card shadow-lg border-0 mb-4 results-card">
                        <div class="card-header results-card-header results-card-header-info py-3">
                            <h5 class="mb-0">
                                <i class="fas fa-stream"></i> Frame Selection Timeline
                            </h5>
                        </div>
                        <div class="card-body">
                            <div class="timeline-container" id="timelineContainer"></div>
                            <div class="timeline-legend">
                                <span><i class="fas fa-square" style="color: #2fbf71;"></i> Selected Frames</span>
                                <span><i class="fas fa-square" style="color: #d8dfeb;"></i> Skipped Frames</span>
                            </div>
                        </div>
                    </div>

                    <div class="card shadow-lg border-0 mb-4 results-card">
                        <div class="card-header results-card-header results-card-header-success py-3">
                            <h5 class="mb-0">
                                <i class="fas fa-star"></i> Top 5 Most Important Frames
                            </h5>
                        </div>
                        <div class="card-body">
                            <div id="topFramesContainer" class="top-frames-grid"></div>
                        </div>
                    </div>

                    <div class="card shadow-lg border-0 mb-4 results-card">
                        <div class="card-header results-card-header bg-${data.complexity_level === 'High' ? 'danger' : data.complexity_level === 'Medium' ? 'warning' : 'success'} text-white py-3">
                            <h5 class="mb-0">
                                <i class="fas fa-chart-line"></i> Scene Complexity Analysis
                            </h5>
                        </div>
                        <div class="card-body">
                            <div class="results-sci-panel">
                                <h6 class="mb-3">${data.sci_description || 'Scene Complexity: ' + data.complexity_level}</h6>
                                <div class="progress results-sci-progress" style="height: 25px;">
                                    <div class="progress-bar bg-${data.sci < 0.33 ? 'success' : data.sci < 0.66 ? 'warning' : 'danger'}" 
                                         role="progressbar" 
                                         style="width: ${data.sci * 100}%;" 
                                         aria-valuenow="${(data.sci * 100).toFixed(1)}" 
                                         aria-valuemin="0" 
                                         aria-valuemax="100">
                                        ${(data.sci * 100).toFixed(1)}%
                                    </div>
                                </div>
                                <small class="text-muted mt-3 d-block">Low (0) ← Scene Complexity Index → High (1)</small>
                            </div>
                        </div>
                    </div>

                    <div class="results-chart-grid">
                        <div class="card shadow-lg border-0 results-card results-chart-card">
                            <div class="card-header results-card-header results-card-header-warm text-dark py-3">
                                <h5 class="mb-0">
                                    <i class="fas fa-chart-line"></i> Motion Intensity Over Time
                                </h5>
                            </div>
                            <div class="card-body chart-card-body">
                                <div class="chart-frame">
                                    <canvas id="motionChart"></canvas>
                                </div>
                            </div>
                        </div>

                        <div class="card shadow-lg border-0 results-card results-chart-card">
                            <div class="card-header results-card-header results-card-header-slate text-white py-3">
                                <h5 class="mb-0">
                                    <i class="fas fa-chart-area"></i> Frame Importance Scores
                                </h5>
                            </div>
                            <div class="card-body chart-card-body">
                                <div class="chart-frame">
                                    <canvas id="importanceChart"></canvas>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <aside class="results-sidebar">
                    <div class="card shadow-lg border-0 bg-light results-card results-sticky-card">
                        <div class="card-header results-card-header results-card-header-slate text-white py-3">
                            <h5 class="mb-0">
                                <i class="fas fa-file-alt"></i> Summary Details
                            </h5>
                        </div>
                        <div class="card-body">
                            <div class="summary-item summary-item-label">
                                <span class="label">Processing Parameters:</span>
                            </div>
                            <div class="summary-item">
                                <span>Selected Class:</span>
                                <span class="value">${data.selected_class || 'All Objects'}</span>
                            </div>
                            <div class="summary-item">
                                <span>Confidence:</span>
                                <span class="value">${data.confidence ? data.confidence.toFixed(2) : 'N/A'}</span>
                            </div>
                            <div class="summary-item">
                                <span>Original Frames:</span>
                                <span class="value">${data.original_frames}</span>
                            </div>
                            <div class="summary-item">
                                <span>Summary Frames:</span>
                                <span class="value">${data.summary_frames}</span>
                            </div>
                            <div class="summary-item">
                                <span>FPS:</span>
                                <span class="value">${data.fps.toFixed(2)}</span>
                            </div>
                        </div>
                    </div>
                </aside>
            </div>
        </div>
    `;

    // Clear and replace content
    document.querySelector('main').innerHTML = resultsHTML;
    isProcessing = false;

    // Render timeline visualization
    if (data.timeline_data) {
        renderTimeline(data.timeline_data);
    }
    
    // Render top frames preview
    if (data.top_frames) {
        renderTopFrames(data.top_frames, data.original_frames);
    }
    
    // Render motion chart
    if (data.motion_data) {
        renderMotionChart(data.motion_data);
    }
    
    // Render importance chart
    if (data.importance_data) {
        renderImportanceChart(data.importance_data);
    }
    // NEW CODE END - Render Visualizations

    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function downloadVideo(filename) {
    window.location.href = `/download/${filename}`;
}

// ==========================================
// Format Seconds to Time
// ==========================================

function formatSeconds(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// ==========================================
// Notification Functions
// ==========================================

function showNotification(message, type = 'info') {
    const alertDiv = document.createElement('div');
    alertDiv.className = `alert alert-${type} alert-dismissible fade show slide-up`;
    alertDiv.setAttribute('role', 'alert');
    alertDiv.innerHTML = `
        ${message}
        <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    `;

    // Insert at top of main content
    const main = document.querySelector('main');
    main.insertBefore(alertDiv, main.firstChild);

    // Auto-dismiss after 5 seconds
    setTimeout(() => {
        alertDiv.remove();
    }, 5000);
}

function showSuccess(message) {
    showNotification(message, 'success');
}

function showError(message) {
    showNotification(message, 'danger');
}

function showWarning(message) {
    showNotification(message, 'warning');
}

// ==========================================
// NEW CODE START - Chart & Timeline Rendering
// ==========================================

let motionChart = null;
let importanceChart = null;

// NEW CODE START - Render Top Frames Preview
function renderTopFrames(topFramesData, totalFrames) {
    const container = document.getElementById('topFramesContainer');
    if (!container) {
        console.warn('topFramesContainer not found');
        return;
    }
   
    container.innerHTML = '';
    
    if (!topFramesData || topFramesData.length === 0) {
        container.innerHTML = '<div class="col-12"><p class="text-muted text-center py-4">No frame data available</p></div>';
        return;
    }

    topFramesData.forEach((frameData, index) => {
        const scorePercent = (frameData.importance_score * 100).toFixed(1);
        const motionPercent = (frameData.motion * 100).toFixed(1);
        const eventLabel = frameData.event || 'Normal Activity';
        const metrics = frameData.causality_metrics || {};
        const objectDelta = typeof metrics.obj_change === 'number' ? metrics.obj_change : 'N/A';
        const objectRatio = typeof metrics.obj_ratio === 'number' ? `${((metrics.obj_ratio - 1) * 100).toFixed(0)}%` : 'N/A';
        const motionRatio = typeof metrics.motion_ratio === 'number' ? `${((metrics.motion_ratio - 1) * 100).toFixed(0)}%` : 'N/A';
        
        const card = document.createElement('article');
        card.className = 'top-frame-card';
        card.style.animationDelay = `${index * 80}ms`;

        card.innerHTML = `
            <div class="top-frame-rank">#${index + 1}</div>
            <div class="top-frame-content">
                <div class="top-frame-header">
                    <div>
                        <h6>Frame #${frameData.frame_index}</h6>
                        <span class="top-frame-score">${scorePercent}% importance</span>
                    </div>
                    <div class="top-frame-badges">
                        <span class="top-frame-chip top-frame-chip-neutral">${eventLabel}</span>
                        <span class="top-frame-chip">Selected</span>
                    </div>
                </div>
                <div class="top-frame-metrics">
                    <span><strong>Score</strong>${frameData.importance_score.toFixed(4)}</span>
                    <span><strong>Motion</strong>${motionPercent}%</span>
                    <span><strong>Objects</strong>${frameData.object_count}</span>
                    <span><strong>Object Delta</strong>${objectDelta}</span>
                    <span><strong>Object Ratio</strong>${objectRatio}</span>
                    <span><strong>Motion Ratio</strong>${motionRatio}</span>
                </div>
                <p class="top-frame-explanation">${frameData.explanation}</p>
            </div>
        `;

        card.dataset.imagePath = frameData.image_path;
        card.dataset.frameId = frameData.frame_index;
        card.dataset.score = scorePercent;
        card.dataset.motion = motionPercent;
        card.dataset.objects = frameData.object_count;
        card.dataset.explanation = frameData.explanation;

        card.addEventListener('click', (e) => {
            e.preventDefault();
            const imagePath = card.dataset.imagePath;
            const frameId = card.dataset.frameId;
            const score = card.dataset.score;
            const motion = card.dataset.motion;
            const objects = card.dataset.objects;
            const explanation = card.dataset.explanation;
            
            console.log('Row clicked - Opening modal', { frameId, imagePath });
            openFrameModal(imagePath, frameId, score, motion, objects, explanation);
        });

        container.appendChild(card);
    });
}

// Frame Modal Handler
function openFrameModal(imagePath, frameId, score, motion, objects, explanation) {
    try {
        console.log('=== OPENING MODAL ===');
        console.log('Frame ID:', frameId);
        console.log('Image Path:', imagePath);
        console.log('Bootstrap available:', typeof bootstrap !== 'undefined');
        
        // Remove any existing modal first
        const existingModal = document.getElementById('frameDetailsModal');
        if (existingModal) {
            try {
                const bsModal = bootstrap.Modal.getInstance(existingModal);
                if (bsModal) bsModal.hide();
            } catch (e) {}
            existingModal.remove();
            console.log('Removed existing modal');
        }
        
        // Create modal HTML with zoom controls
        const modalHTML = `
            <style>
                #imageContainer:fullscreen {
                    width: 100vw !important;
                    height: 100vh !important;
                    max-width: 100vw !important;
                }
                
                #frameImg {
                    user-select: none;
                    -webkit-user-select: none;
                }
                
                #fullscreenBtn:hover {
                    background: #218838 !important;
                    transform: scale(1.05);
                }
            </style>
            <div id="frameDetailsModal" class="modal fade" tabindex="-1" role="dialog">
                <div class="modal-dialog modal-lg modal-dialog-centered" role="document" style="max-width: 900px;">
                    <div class="modal-content">
                        <div class="modal-header bg-primary text-white">
                            <h5 class="modal-title">📸 Frame #${frameId} - Details</h5>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
                        </div>
                        <div class="modal-body">
                            <div class="row">
                                <div class="col-md-7">
                                    <h6 style="margin-bottom: 10px;">Frame Image with Detections</h6>
                                    <!-- Zoom Controls -->
                                    <div style="margin-bottom: 10px; background: #f0f0f0; padding: 10px; border-radius: 5px; display: flex; gap: 5px; align-items: center; flex-wrap: wrap;">
                                        <button id="zoomInBtn" style="background: #007bff; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 14px;">🔍 +</button>
                                        <button id="zoomOutBtn" style="background: #007bff; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 14px;">🔍 −</button>
                                        <button id="zoomResetBtn" style="background: #6c757d; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 14px;">✓ Reset</button>
                                        <button id="fullscreenBtn" style="background: #28a745; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 14px;">⛶ Full Screen</button>
                                        <span id="zoomLevel" style="margin-left: auto; font-weight: bold; color: #333; font-size: 14px;">Zoom: 100%</span>
                                    </div>
                                    <!-- Image Container with Scroll -->
                                    <div id="imageContainer" style="width: 100%; height: 450px; overflow: auto; border: 3px solid #007bff; border-radius: 10px; background: #f9f9f9; display: flex; align-items: center; justify-content: center;">
                                        <img id="frameImg" src="${imagePath}" alt="Frame ${frameId}" style="max-width: 100%; max-height: 100%; object-fit: contain; cursor: grab; transition: transform 0.2s ease; display: block;">
                                    </div>
                                </div>
                                <div class="col-md-5">
                                    <h6 style="margin-bottom: 15px;">📊 Metrics</h6>
                                    <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; line-height: 2.2;">
                                        <div><strong>Frame:</strong> #${frameId}</div>
                                        <div><strong>Score:</strong> ${score}%</div>
                                        <div><strong>Motion:</strong> ${motion}%</div>
                                        <div><strong>Objects:</strong> ${objects}</div>
                                        <hr style="margin: 10px 0;">
                                        <div><strong>Why:</strong></div>
                                        <small style="color: #555;">${explanation}</small>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        // Add to body
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        console.log('Modal HTML inserted');
        
        // Get modal element and show
        const modalElement = document.getElementById('frameDetailsModal');
        
        if (!modalElement) {
            console.error('Modal element not found after insertion');
            return;
        }
        
        // Initialize zoom functionality
        let zoomLevel = 100;
        const frameImg = document.getElementById('frameImg');
        const zoomLevelDisplay = document.getElementById('zoomLevel');
        const imageContainer = document.getElementById('imageContainer');
        
        function updateZoom() {
            frameImg.style.transform = `scale(${zoomLevel / 100})`;
            zoomLevelDisplay.textContent = `Zoom: ${zoomLevel}%`;
        }
        
        // Zoom in button
        document.getElementById('zoomInBtn').addEventListener('click', () => {
            if (zoomLevel < 300) {
                zoomLevel += 25;
                updateZoom();
            }
        });
        
        // Zoom out button
        document.getElementById('zoomOutBtn').addEventListener('click', () => {
            if (zoomLevel > 50) {
                zoomLevel -= 25;
                updateZoom();
            }
        });
        
        // Reset button
        document.getElementById('zoomResetBtn').addEventListener('click', () => {
            zoomLevel = 100;
            updateZoom();
        });
        
        // Full screen button
        document.getElementById('fullscreenBtn').addEventListener('click', () => {
            try {
                const elem = imageContainer;
                
                if (!document.fullscreenElement) {
                    // Enter fullscreen
                    if (elem.requestFullscreen) {
                        elem.requestFullscreen().catch(err => {
                            console.error(`Error attempting to enable fullscreen: ${err.message}`);
                        });
                    } else if (elem.webkitRequestFullscreen) {
                        elem.webkitRequestFullscreen();
                    } else if (elem.mozRequestFullScreen) {
                        elem.mozRequestFullScreen();
                    } else if (elem.msRequestFullscreen) {
                        elem.msRequestFullscreen();
                    }
                } else {
                    // Exit fullscreen
                    if (document.exitFullscreen) {
                        document.exitFullscreen();
                    } else if (document.webkitExitFullscreen) {
                        document.webkitExitFullscreen();
                    } else if (document.mozCancelFullScreen) {
                        document.mozCancelFullScreen();
                    } else if (document.msExitFullscreen) {
                        document.msExitFullscreen();
                    }
                }
            } catch (err) {
                console.error('Fullscreen error:', err);
            }
        });
        
        // Update button text when fullscreen changes
        document.addEventListener('fullscreenchange', () => {
            const btn = document.getElementById('fullscreenBtn');
            if (btn) {
                btn.textContent = document.fullscreenElement ? '⛶ Exit Full Screen' : '⛶ Full Screen';
            }
        });
        
        // Scroll wheel zoom
        imageContainer.addEventListener('wheel', (e) => {
            e.preventDefault();
            if (e.deltaY < 0) {
                if (zoomLevel < 300) {
                    zoomLevel += 25;
                    updateZoom();
                }
            } else {
                if (zoomLevel > 50) {
                    zoomLevel -= 25;
                    updateZoom();
                }
            }
        }, { passive: false });
        
        // Initialize and show with Bootstrap Modal
        setTimeout(() => {
            try {
                if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
                    const modal = new bootstrap.Modal(modalElement, {
                        backdrop: 'static',
                        keyboard: true
                    });
                    modal.show();
                    console.log('✓ Modal displayed successfully');
                } else {
                    console.error('Bootstrap Modal class not found');
                }
            } catch (err) {
                console.error('Error initializing bootstrap modal:', err);
            }
        }, 100);
        
    } catch (error) {
        console.error('❌ Error in openFrameModal:', error);
        console.error('Stack:', error.stack);
    }
}

// OLD CODE REMOVED - Frame rendering now handled in result.html

// Show loading overlay
function showLoading(message = 'Processing your video...') {
    const loadingHTML = `
        <div class="loading-overlay" id="loadingOverlay">
            <div class="loading-spinner-wrapper">
                <div class="loader mx-auto mb-3" aria-hidden="true">
                    <span class="loader-text" id="overlayLoaderText">INITIALIZING</span>
                    <span class="load"></span>
                </div>
                <h5 id="loadingMessage">${message}</h5>
                <p class="loader-status mb-1" id="processingProgressLabel">Estimated progress</p>
                <p class="loader-progress-text mb-0">
                    <span id="processingProgress">0%</span>
                </p>
            </div>
        </div>
    `;
    
    if (!document.getElementById('loadingOverlay')) {
        document.body.insertAdjacentHTML('beforeend', loadingHTML);
    }
}

// Hide loading overlay
function hideLoading() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) {
        overlay.remove();
    }
}

// Render timeline visualization
function renderTimeline(timelineData) {
    const container = document.getElementById('timelineContainer');
    if (!container) return;
    
    container.innerHTML = '';
    
    timelineData.forEach((selected, index) => {
        const block = document.createElement('div');
        block.className = `timeline-block ${selected ? 'timeline-block-selected' : 'timeline-block-skipped'}`;
        block.title = `Frame ${index}: ${selected ? 'Selected' : 'Skipped'}`;
        container.appendChild(block);
    });
}

function buildChartOptions(yTitle, isBar = false) {
    return {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
            duration: 1100,
            easing: 'easeOutQuart'
        },
        interaction: {
            mode: 'index',
            intersect: false
        },
        plugins: {
            legend: {
                display: true,
                position: 'top',
                labels: {
                    boxWidth: 14,
                    color: '#304155',
                    font: {
                        family: 'Segoe UI',
                        size: 12,
                        weight: '600'
                    }
                }
            },
            tooltip: {
                backgroundColor: 'rgba(16, 24, 40, 0.92)',
                padding: 12,
                titleColor: '#ffffff',
                bodyColor: '#e6edf6',
                displayColors: false
            }
        },
        scales: {
            y: {
                beginAtZero: true,
                max: 1.0,
                grid: {
                    color: 'rgba(134, 152, 173, 0.16)'
                },
                ticks: {
                    color: '#607086'
                },
                title: {
                    display: true,
                    text: yTitle,
                    color: '#304155',
                    font: {
                        family: 'Segoe UI',
                        size: 12,
                        weight: '700'
                    }
                }
            },
            x: {
                grid: {
                    display: false
                },
                ticks: {
                    color: '#7d8ea3',
                    maxRotation: 0,
                    autoSkip: true,
                    maxTicksLimit: 12
                },
                title: {
                    display: true,
                    text: 'Time Segment',
                    color: '#304155',
                    font: {
                        family: 'Segoe UI',
                        size: 12,
                        weight: '700'
                    }
                }
            }
        }
    };
}

// Render motion intensity chart
function renderMotionChart(motionData) {
    const ctx = document.getElementById('motionChart');
    if (!ctx) return;
    
    // Destroy existing chart if any
    if (motionChart) {
        motionChart.destroy();
    }
    
    motionChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: motionData.map((_, i) => i),
            datasets: [{
                label: 'Motion Intensity',
                data: motionData,
                borderColor: '#f59e0b',
                backgroundColor: 'rgba(245, 158, 11, 0.18)',
                tension: 0.36,
                fill: true,
                pointRadius: 0,
                pointHoverRadius: 4,
                borderWidth: 3
            }]
        },
        options: buildChartOptions('Motion Intensity')
    });
}

// Render frame importance scores chart
function renderImportanceChart(importanceData) {
    const ctx = document.getElementById('importanceChart');
    if (!ctx) return;
    
    // Destroy existing chart if any
    if (importanceChart) {
        importanceChart.destroy();
    }
    
    importanceChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: importanceData.map((_, i) => i),
            datasets: [{
                label: 'Frame Importance Score',
                data: importanceData,
                backgroundColor: 'rgba(47, 191, 113, 0.78)',
                borderColor: '#23945a',
                borderWidth: 1,
                borderRadius: 8,
                borderSkipped: false,
                maxBarThickness: 18
            }]
        },
        options: buildChartOptions('Importance Score', true)
    });
}

// NEW CODE END - Chart & Timeline Rendering
// ==========================================

// ==========================================
// Initialize on Load
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
    console.log('CCTV Video Summarization System loaded');
    
    // Fetch and display app config
    fetch('/api/config')
        .then(r => r.json())
        .then(config => {
            console.log('App config:', config);
        })
        .catch(e => console.error('Failed to load config:', e));
});
