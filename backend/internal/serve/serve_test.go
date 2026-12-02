package serve

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestRunServesThenStopsOnCancel(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	addr := make(chan string, 1)
	done := make(chan error, 1)
	h := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte("ok")) })
	go func() {
		done <- Run(ctx, "127.0.0.1:0", h, slog.New(slog.NewTextHandler(io.Discard, nil)), func(a string) { addr <- a })
	}()
	res, err := http.Get("http://" + <-addr)
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("%v %v", res, err)
	}
	res.Body.Close()
	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("graceful stop returned %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("did not stop")
	}
}

func TestRunFailsOnABusyAddress(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	addr := make(chan string, 1)
	first := make(chan error, 1)
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	go func() { first <- Run(ctx, "127.0.0.1:0", http.NotFoundHandler(), quiet, func(a string) { addr <- a }) }()
	if err := Run(ctx, <-addr, http.NotFoundHandler(), quiet, nil); err == nil {
		t.Fatal("listening twice on one address must fail")
	}
	cancel()
	if err := <-first; err != nil {
		t.Fatalf("the first server stops cleanly: %v", err)
	}
}

func TestStuckRequestIsCutOffWhenTheShutdownTimeLimitPasses(t *testing.T) {
	old := shutdownTimeout
	shutdownTimeout = 150 * time.Millisecond
	t.Cleanup(func() { shutdownTimeout = old })

	release := make(chan struct{})
	started := make(chan struct{})
	h := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		close(started)
		<-release
	})
	ctx, cancel := context.WithCancel(context.Background())
	addr := make(chan string, 1)
	done := make(chan error, 1)
	go func() {
		done <- Run(ctx, "127.0.0.1:0", h, slog.New(slog.NewTextHandler(io.Discard, nil)), func(a string) { addr <- a })
	}()
	clientErr := make(chan error, 1)
	go func() {
		res, err := http.Get("http://" + <-addr)
		if err == nil {
			res.Body.Close()
		}
		clientErr <- err
	}()
	<-started
	cancel()

	select {
	case err := <-done:
		if err == nil || !strings.Contains(err.Error(), "shutdown") {
			t.Fatalf("a drain that times out is reported, got %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Run must return once the shutdown limit passes, even with a stuck request")
	}
	select {
	case err := <-clientErr:
		if err == nil {
			t.Fatal("the stuck request must be cut off, not answered")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the stuck client connection stayed open")
	}
	close(release)
}

func TestSecondSignalEndsTheProcessWithoutWaitingForTheDrain(t *testing.T) {
	if os.Getenv("SERVE_TEST_HELPER") == "1" {
		helperProcess()
		return
	}
	if runtime.GOOS == "windows" {
		t.Skip("POSIX signals")
	}
	cmd := exec.Command(os.Args[0], "-test.run=^TestSecondSignalEndsTheProcessWithoutWaitingForTheDrain$")
	cmd.Env = append(os.Environ(), "SERVE_TEST_HELPER=1")
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cmd.Process.Kill() })
	lines := bufio.NewScanner(out)
	waitFor := func(prefix string) string {
		for lines.Scan() {
			if strings.HasPrefix(lines.Text(), prefix) {
				return strings.TrimPrefix(lines.Text(), prefix)
			}
		}
		t.Fatalf("the helper never printed %q", prefix)
		return ""
	}
	addr := waitFor("addr=")
	go http.Get("http://" + addr)
	waitFor("handling")

	start := time.Now()
	_ = cmd.Process.Signal(syscall.SIGTERM)
	waitFor("draining")
	_ = cmd.Process.Signal(syscall.SIGTERM)
	waited := make(chan error, 1)
	go func() { waited <- cmd.Wait() }()
	select {
	case err := <-waited:
		var exit *exec.ExitError
		if !errors.As(err, &exit) {
			t.Fatalf("a second signal must kill the process, got %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the second signal was swallowed and the process kept draining")
	}
	if time.Since(start) > 5*time.Second {
		t.Fatal("too slow")
	}
}

func helperProcess() {
	ctx, stop := SignalContext()
	defer stop()
	block := make(chan struct{})
	h := http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		fmt.Println("handling")
		<-block
	})
	logger := slog.New(slog.NewTextHandler(drainAnnouncer{}, nil))
	_ = Run(ctx, "127.0.0.1:0", h, logger, func(a string) { fmt.Println("addr=" + a) })
}

type drainAnnouncer struct{}

func (drainAnnouncer) Write(p []byte) (int, error) {
	if strings.Contains(string(p), "shutting down") {
		fmt.Println("draining")
	}
	return len(p), nil
}
