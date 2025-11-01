/**
 * Simple console spinner utility for indicating progress
 */

class Spinner {
    constructor(message = 'Processing...') {
        this.message = message;
        this.frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
        this.currentFrame = 0;
        this.interval = null;
        this.isSpinning = false;
    }

    start() {
        if (this.isSpinning) return;
        
        this.isSpinning = true;
        this.currentFrame = 0;
        
        // Hide cursor
        process.stdout.write('\x1B[?25l');
        
        this.interval = setInterval(() => {
            const frame = this.frames[this.currentFrame];
            process.stdout.write(`\r${frame} ${this.message}`);
            this.currentFrame = (this.currentFrame + 1) % this.frames.length;
        }, 100);
    }

    updateMessage(message) {
        this.message = message;
    }

    stop(finalMessage = null) {
        if (!this.isSpinning) return;
        
        this.isSpinning = false;
        
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
        
        // Clear current line and show cursor
        process.stdout.write('\r\x1B[K');
        process.stdout.write('\x1B[?25h');
        
        if (finalMessage) {
            console.log(finalMessage);
        }
    }

    succeed(message) {
        this.stop(`✅ ${message}`);
    }

    fail(message) {
        this.stop(`❌ ${message}`);
    }
}

module.exports = Spinner;