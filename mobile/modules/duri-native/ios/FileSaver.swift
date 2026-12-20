import ExpoModulesCore
import Photos
import UIKit

/// The system's "Save to Files": the person picks the folder, the file is copied there.
final class FileSaver: NSObject, UIDocumentPickerDelegate {
  private var answer: ((Bool) -> Void)?
  /// The picker keeps its delegate weakly.
  private var own: FileSaver?

  func present(_ url: URL, from: UIViewController, _ answer: @escaping (Bool) -> Void) {
    self.answer = answer
    own = self
    let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
    picker.delegate = self
    from.present(picker, animated: true)
  }

  private func finish(_ saved: Bool) {
    answer?(saved)
    answer = nil
    own = nil
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finish(true) }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(false) }

  /// Adds a picture or a film to the photo library; the app can't see what is in there.
  static func photos(_ url: URL, _ answer: @escaping (Bool) -> Void) {
    PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
      guard status == .authorized || status == .limited else { return answer(false) }
      PHPhotoLibrary.shared().performChanges({
        let film = ["mp4", "mov", "m4v"].contains(url.pathExtension.lowercased())
        PHAssetCreationRequest.forAsset().addResource(with: film ? .video : .photo, fileURL: url, options: nil)
      }) { saved, _ in answer(saved) }
    }
  }
}
